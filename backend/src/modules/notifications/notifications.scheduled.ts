import type { PrismaClient } from '../../generated/prisma/client.js'
import { CATALOG } from '../catalog/catalog.data.js'
import { catalogTextKey } from '../catalog/catalog.service.js'
import { planFor, regionFor } from '../plans/plan-catalog.js'
import { DEFAULT_TIME_ZONE, EVENING_HOUR, MORNING_HOUR } from './notifications.kinds.js'
import { kindOn } from './notifications.repository.js'
import type { NotificationsService } from './notifications.service.js'

const DAY_MS = 24 * 60 * 60_000
/** "YYYY-MM-DD" N days ago, to compare with ListeningDay.day */
const dayAgo = (days: number, now = Date.now()) => new Date(now - days * DAY_MS).toISOString().slice(0, 10)
const utcPeriod = (d: Date) => d.toISOString().slice(0, 7)
const previousPeriod = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
const monthName = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' })

// Reminders to come back: after this many quiet days, not again within as many days,
// at most this many in a row without listening, and not to listeners gone longer than a month
const QUIET_DAYS = 3
const MAX_UNANSWERED = 3
const GONE_DAYS = 30
// A document counts as started once this much of it has been heard
const STARTED_SEC = 60
// "Minutes are back" goes to listeners who used most of last month's
const USED_MOST = 0.8
// Plans that end without renewing are mentioned this many days before
const PLAN_NOTICE_DAYS = 3

/** The hour (0–23) and date in a time zone; null for a zone this server doesn't know */
function localTime(timeZone: string, now: Date) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now)
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    return { hour: Number(get('hour')), date: `${get('year')}-${get('month')}-${get('day')}` }
  } catch {
    return null
  }
}

/**
 * The notifications sent on a timetable, from an hourly job. Each goes out at a
 * set hour of the listener's own day (their phone's time zone): reminders to come
 * back and new hearts in the evening, plan and contest news in the morning. Dedupe
 * keys make a second run in the same hour (a retry) send nothing new.
 */
export class ScheduledNotifications {
  constructor(
    private readonly db: PrismaClient,
    private readonly notifications: NotificationsService,
  ) {}

  async run(now = new Date()) {
    const evening = await this.zonesAt(EVENING_HOUR, now)
    const morning = await this.zonesAt(MORNING_HOUR, now)
    const sent = {
      comeBack: evening.zones.length ? await this.comeBack(evening.zones, now) : 0,
      hearts: evening.zones.length ? await this.newHearts(evening.zones, evening.dates, now) : 0,
      planEnding: morning.zones.length ? await this.planEnding(morning.zones, now) : 0,
      monthStart: 0,
    }
    // Allowances and contests run on UTC months: their news goes out on the morning of the first
    // day both the listener's calendar and UTC are in the new month
    const monthStartZones = morning.zones.filter((z) => {
      const local = localTime(z ?? DEFAULT_TIME_ZONE, now)
      return local && local.date.slice(0, 7) === utcPeriod(now) && Number(local.date.slice(8)) <= 2
    })
    if (monthStartZones.length) sent.monthStart = (await this.minutesBack(monthStartZones, now)) + (await this.contestOpen(monthStartZones, now))
    return sent
  }

  /** The time zones (null: phones that never said) where it's now `hour` o'clock, and each one's date */
  private async zonesAt(hour: number, now: Date) {
    const rows = await this.db.user.groupBy({ by: ['timeZone'], where: { closedAt: null } })
    const zones: (string | null)[] = []
    const dates = new Map<string | null, string>()
    for (const { timeZone } of rows) {
      const local = localTime(timeZone ?? DEFAULT_TIME_ZONE, now)
      if (local?.hour !== hour) continue
      zones.push(timeZone)
      dates.set(timeZone, local.date)
    }
    return { zones, dates }
  }

  private inZones(zones: (string | null)[]) {
    const named = zones.filter((z): z is string => !!z)
    return { OR: [...(named.length ? [{ timeZone: { in: named } }] : []), ...(zones.includes(null) ? [{ timeZone: null }] : [])] }
  }

  /**
   * Listeners who went quiet a few days ago: the document they were in the
   * middle of, or else this week's free classic. Only for listeners with a phone
   * to tell, a few in a row at most, and not for those gone over a month.
   */
  private async comeBack(zones: (string | null)[], now: Date) {
    const users = await this.db.user.findMany({
      where: {
        closedAt: null,
        ...this.inZones(zones),
        ...kindOn('reminders'),
        pushDevices: { some: {} },
        listeningDays: { some: { day: { gte: dayAgo(GONE_DAYS, now.getTime()) } }, none: { day: { gte: dayAgo(QUIET_DAYS, now.getTime()) } } },
      },
      select: {
        id: true,
        listeningDays: { orderBy: { day: 'desc' }, take: 1, select: { day: true } },
        notifications: { where: { kind: 'reminders', createdAt: { gte: new Date(now.getTime() - GONE_DAYS * DAY_MS) } }, select: { createdAt: true } },
      },
    })
    let sent = 0
    for (const user of users) {
      const lastListened = new Date(`${user.listeningDays[0].day}T23:59:59Z`)
      const since = user.notifications.filter((n) => n.createdAt > lastListened)
      if (since.length >= MAX_UNANSWERED || since.some((n) => n.createdAt.getTime() > now.getTime() - QUIET_DAYS * DAY_MS)) continue
      const notice = (await this.unfinished(user.id, now)) ?? (await this.weeklyClassic(user.id, now))
      if (notice && (await this.notifications.notifyQuietly(user.id, notice))) sent++
    }
    return sent
  }

  /** The document they were last in the middle of */
  private async unfinished(userId: string, now: Date) {
    const state = await this.db.playbackState.findFirst({
      where: { userId, completedAt: null, listenedSec: { gte: STARTED_SEC }, document: { status: 'READY', isScript: false, masterOf: { is: null } } },
      orderBy: { updatedAt: 'desc' },
      select: { chunkIndex: true, document: { select: { id: true, title: true, chunkCount: true, estimatedDurationSec: true } } },
    })
    if (!state) return null
    const doc = state.document
    const leftMin = Math.round((doc.estimatedDurationSec * (1 - state.chunkIndex / Math.max(doc.chunkCount, 1))) / 60)
    return {
      kind: 'reminders' as const,
      topic: 'come-back',
      title: 'Pick up where you left off',
      body: leftMin >= 2 ? `“${doc.title}”: about ${leftMin} minutes left.` : `“${doc.title}” is waiting where you stopped.`,
      url: `/listen?doc=${doc.id}`,
      dedupeKey: `come-back:${now.toISOString().slice(0, 10)}`,
    }
  }

  /** A classic from Explore they haven't added, in a language they listen in; once a week at most */
  private async weeklyClassic(userId: string, now: Date) {
    const [recent, added] = await Promise.all([
      this.db.document.findMany({ where: { userId, masterOf: { is: null } }, orderBy: { updatedAt: 'desc' }, take: 10, select: { language: true } }),
      this.db.document.findMany({ where: { userId, fileKey: { in: CATALOG.map((c) => catalogTextKey(c.id)) } }, select: { fileKey: true } }),
    ])
    const languages = new Set(recent.map((d) => d.language?.split(/[,-]/)[0]).filter(Boolean))
    const have = new Set(added.map((d) => d.fileKey))
    const choices = CATALOG.filter((c) => !have.has(catalogTextKey(c.id)) && (!languages.size || languages.has(c.language)))
    if (!choices.length) return null
    // The same pick all week for a listener, a different one each week
    const week = Math.floor(now.getTime() / (7 * DAY_MS))
    const pick = choices[(week + userId.charCodeAt(0)) % choices.length]
    return {
      kind: 'reminders' as const,
      topic: 'weekly-classic',
      title: 'A free classic for this week',
      body: `${pick.title} by ${pick.author}, about ${pick.minutes} minutes. Free in Explore.`,
      url: '/explore',
      dedupeKey: `weekly-classic:${week}`,
    }
  }

  /** Writers whose work got hearts in the last day: one note a day, not one per heart */
  private async newHearts(zones: (string | null)[], dates: Map<string | null, string>, now: Date) {
    const since = new Date(now.getTime() - DAY_MS)
    const votes = await this.db.publicationVote.groupBy({ by: ['publicationId'], where: { createdAt: { gte: since } }, _count: { _all: true } })
    if (!votes.length) return 0
    const publications = await this.db.publication.findMany({
      where: { id: { in: votes.map((v) => v.publicationId) }, status: 'LIVE', user: { closedAt: null, ...this.inZones(zones), ...kindOn('community') } },
      select: { id: true, title: true, userId: true, user: { select: { timeZone: true } } },
    })
    const count = new Map(votes.map((v) => [v.publicationId, v._count._all]))
    const byWriter = new Map<string, { total: number; top: { title: string; hearts: number }; zone: string | null; pieces: number }>()
    for (const p of publications) {
      const hearts = count.get(p.id) ?? 0
      const w = byWriter.get(p.userId) ?? { total: 0, top: { title: p.title, hearts }, zone: p.user.timeZone, pieces: 0 }
      w.total += hearts
      w.pieces++
      if (hearts > w.top.hearts) w.top = { title: p.title, hearts }
      byWriter.set(p.userId, w)
    }
    let sent = 0
    for (const [userId, w] of byWriter) {
      const sentNow = await this.notifications.notifyQuietly(userId, {
        kind: 'community',
        topic: 'new-hearts',
        title: w.total === 1 ? 'Someone loved your writing' : `${w.total} new hearts for your writing`,
        body: w.pieces > 1 ? `“${w.top.title}” and your other pieces in Explore.` : `“${w.top.title}” in Explore.`,
        url: '/community/mine',
        dedupeKey: `new-hearts:${dates.get(w.zone) ?? now.toISOString().slice(0, 10)}`,
      })
      if (sentNow) sent++
    }
    return sent
  }

  /** Paid plans ending within a few days without renewing */
  private async planEnding(zones: (string | null)[], now: Date) {
    const users = await this.db.user.findMany({
      where: { closedAt: null, ...this.inZones(zones), plan: { not: 'free' }, planRenews: false, planExpiresAt: { gt: now, lte: new Date(now.getTime() + PLAN_NOTICE_DAYS * DAY_MS) } },
      select: { id: true, plan: true, planExpiresAt: true, timeZone: true },
    })
    let sent = 0
    for (const u of users) {
      const ends = u.planExpiresAt!.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: u.timeZone ?? DEFAULT_TIME_ZONE })
      const name = planFor(u.plan).name
      const done = await this.notifications.notifyQuietly(u.id, {
        kind: 'updates',
        topic: 'plan-ending',
        title: `Your ${name} plan ends ${ends}`,
        body: `Renew it in Plans to keep your minutes and everything in ${name}.`,
        url: '/plans',
        dedupeKey: `plan-ending:${u.planExpiresAt!.toISOString().slice(0, 10)}`,
      })
      if (done) sent++
    }
    return sent
  }

  /** On the 1st: listeners who used most of last month's minutes hear that they're back */
  private async minutesBack(zones: (string | null)[], now: Date) {
    const months = await this.db.usageMonth.findMany({
      where: { period: previousPeriod(now), user: { closedAt: null, ...this.inZones(zones) } },
      select: { userId: true, naturalSec: true, expressiveSec: true, bonusNaturalSec: true, user: { select: { plan: true, billingCountry: true } } },
    })
    const due = months
      .filter((m) => {
        const allowance = planFor(m.user.plan).allowances[regionFor(m.user.billingCountry)]
        const natural = allowance.naturalMinutes * 60 + m.bonusNaturalSec
        // Free's Expressive minutes are a one-time trial: they don't come back
        const expressive = allowance.expressiveTrial ? 0 : allowance.expressiveMinutes * 60
        return (natural > 0 && m.naturalSec >= natural * USED_MOST) || (expressive > 0 && m.expressiveSec >= expressive * USED_MOST)
      })
      .map((m) => m.userId)
    return this.notifications.notifyManyQuietly(due, {
      kind: 'updates',
      topic: 'minutes-back',
      title: 'Your minutes are back',
      body: `${monthName(utcPeriod(now))}'s minutes are ready. Pick up where you left off.`,
      url: '/',
      dedupeKey: `minutes-back:${utcPeriod(now)}`,
    })
  }

  /** On the 1st: the month's writing contest, to listeners who write or vote in Explore */
  private async contestOpen(zones: (string | null)[], now: Date) {
    const month = utcPeriod(now)
    const [contest, users] = await Promise.all([
      this.db.contest.findUnique({ where: { month }, select: { theme: true } }),
      this.db.user.findMany({
        where: {
          closedAt: null,
          ...this.inZones(zones),
          OR: [{ publications: { some: {} } }, { publicationVotes: { some: { createdAt: { gte: new Date(now.getTime() - 60 * DAY_MS) } } } }],
        },
        select: { id: true },
      }),
    ])
    return this.notifications.notifyManyQuietly(
      users.map((u) => u.id),
      {
        kind: 'community',
        topic: 'contest-open',
        title: `The ${monthName(month)} writing contest is open`,
        body: `${contest?.theme ? `This month: ${contest.theme}. ` : ''}Publish a story or poem in Explore by the month's end; the most-loved win Expressive minutes.`,
        url: '/explore',
        dedupeKey: `contest-open:${month}`,
      },
    )
  }
}
