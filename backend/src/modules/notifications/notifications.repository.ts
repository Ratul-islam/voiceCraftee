import type { Prisma, PrismaClient } from '../../generated/prisma/client.js'
import { KIND_SWITCH, NOTIFICATION_KINDS, type NoticeInput, type NotificationKind } from './notifications.kinds.js'
import type { Audience } from './notifications.schema.js'

// A listener can be signed in on a few phones; the oldest beyond this stop getting notifications
const DEVICES_PER_USER = 10

const DAY_MS = 24 * 60 * 60_000
/** "YYYY-MM-DD" N days ago, to compare with ListeningDay.day */
const dayAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10)

/** Listeners with this kind switched on (no preferences saved yet: everything is on) */
export const kindOn = (kind: NotificationKind): Prisma.UserWhereInput => ({
  OR: [{ preference: null }, { preference: { [KIND_SWITCH[kind]]: true } }],
})

export class NotificationsRepository {
  constructor(private readonly db: PrismaClient) {}

  // Phones

  /** The phone belongs to whoever signed in on it last */
  async saveDevice(userId: string, token: string, platform: string) {
    const now = new Date()
    await this.db.pushDevice.upsert({
      where: { token },
      create: { token, userId, platform },
      update: { userId, platform, lastSeenAt: now },
    })
    const extra = await this.db.pushDevice.findMany({ where: { userId }, orderBy: { lastSeenAt: 'desc' }, skip: DEVICES_PER_USER, select: { token: true } })
    if (extra.length) await this.db.pushDevice.deleteMany({ where: { token: { in: extra.map((d) => d.token) } } })
  }

  forgetDevice(userId: string, token: string) {
    return this.db.pushDevice.deleteMany({ where: { userId, token } })
  }

  forgetTokens(tokens: string[]) {
    return this.db.pushDevice.deleteMany({ where: { token: { in: tokens } } })
  }

  devicesOf(userIds: string[]) {
    return this.db.pushDevice.findMany({ where: { userId: { in: userIds } }, select: { token: true, userId: true } })
  }

  // Switches

  async settings(userId: string) {
    const p = await this.db.userPreference.findUnique({ where: { userId } })
    return Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, p?.[KIND_SWITCH[k]] ?? true])) as Record<NotificationKind, boolean>
  }

  async saveSettings(userId: string, changes: Partial<Record<NotificationKind, boolean>>) {
    const data = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined).map(([k, v]) => [KIND_SWITCH[k as NotificationKind], v]))
    await this.db.userPreference.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  }

  /** Which of these listeners have the kind on */
  async withKindOn(userIds: string[], kind: NotificationKind) {
    const users = await this.db.user.findMany({ where: { id: { in: userIds }, closedAt: null, ...kindOn(kind) }, select: { id: true } })
    return users.map((u) => u.id)
  }

  // Notifications

  /** Null when this listener already had a notification with the same dedupe key */
  async create(userId: string, n: NoticeInput) {
    try {
      return await this.db.notification.create({
        data: { userId, kind: n.kind, topic: n.topic, title: n.title, body: n.body, url: n.url ?? null, dedupeKey: n.dedupeKey ?? null },
      })
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return null
      throw e
    }
  }

  /** The same notification for many listeners; only the rows made now come back (not ones a dedupe key already had) */
  createForMany(userIds: string[], n: NoticeInput, campaignId?: string) {
    return this.db.notification.createManyAndReturn({
      data: userIds.map((userId) => ({ userId, kind: n.kind, topic: n.topic, title: n.title, body: n.body, url: n.url ?? null, dedupeKey: n.dedupeKey ?? null, campaignId })),
      skipDuplicates: true,
    })
  }

  markPushed(ids: string[]) {
    return this.db.notification.updateMany({ where: { id: { in: ids } }, data: { pushedAt: new Date() } })
  }

  inbox(userId: string, before: Date | undefined, take: number) {
    return this.db.notification.findMany({
      where: { userId, ...(before && { createdAt: { lt: before } }) },
      orderBy: { createdAt: 'desc' },
      take,
      select: { id: true, kind: true, topic: true, title: true, body: true, url: true, readAt: true, createdAt: true },
    })
  }

  unreadCount(userId: string) {
    return this.db.notification.count({ where: { userId, readAt: null } })
  }

  markRead(userId: string, ids?: string[]) {
    return this.db.notification.updateMany({ where: { userId, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } })
  }

  async markOpened(userId: string, id: string) {
    const now = new Date()
    await this.db.notification.updateMany({ where: { id, userId, openedAt: null }, data: { openedAt: now } })
    await this.db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: now } })
  }

  /** Recent notifications of one kind, to keep reminders few */
  recentOfKind(userIds: string[], kind: NotificationKind, since: Date) {
    return this.db.notification.findMany({ where: { userId: { in: userIds }, kind, createdAt: { gte: since } }, select: { userId: true, createdAt: true } })
  }

  // Campaigns

  /** A page of a campaign's audience, by id, with offers switched on */
  audiencePage(audience: Audience, afterId: string | null, take: number) {
    return this.db.user.findMany({
      where: { AND: [audienceWhere(audience), kindOn('offers'), ...(afterId ? [{ id: { gt: afterId } }] : [])] },
      orderBy: { id: 'asc' },
      take,
      select: { id: true },
    })
  }

  async audienceSize(audience: Audience) {
    const where: Prisma.UserWhereInput = { AND: [audienceWhere(audience), kindOn('offers')] }
    const [recipients, withPhone] = await Promise.all([
      this.db.user.count({ where }),
      this.db.user.count({ where: { AND: [where, { pushDevices: { some: {} } }] } }),
    ])
    return { recipients, withPhone }
  }

  createCampaign(data: { title: string; body: string; url: string | null; audience: Audience; sendAt: Date }) {
    return this.db.notificationCampaign.create({ data })
  }

  findCampaign(id: string) {
    return this.db.notificationCampaign.findUnique({ where: { id } })
  }

  /** Moves a campaign on only from the state expected, so two runs can't both send it */
  async moveCampaign(id: string, from: 'SCHEDULED' | 'SENDING', data: Prisma.NotificationCampaignUpdateManyMutationInput) {
    return (await this.db.notificationCampaign.updateMany({ where: { id, status: from }, data })).count > 0
  }

  addToCampaign(id: string, recipients: number, pushed: number) {
    return this.db.notificationCampaign.update({ where: { id }, data: { recipients: { increment: recipients }, pushed: { increment: pushed } } })
  }

  async listCampaigns(take: number) {
    const campaigns = await this.db.notificationCampaign.findMany({ orderBy: { createdAt: 'desc' }, take })
    const opened = await this.db.notification.groupBy({
      by: ['campaignId'],
      where: { campaignId: { in: campaigns.map((c) => c.id) }, openedAt: { not: null } },
      _count: { _all: true },
    })
    const openedBy = new Map(opened.map((o) => [o.campaignId, o._count._all]))
    return campaigns.map((c) => ({ ...c, opened: openedBy.get(c.id) ?? 0 }))
  }
}

/** A campaign's audience as a filter on users (open accounts only) */
export function audienceWhere(a: Audience): Prisma.UserWhereInput {
  return {
    closedAt: null,
    ...(a.plans && { plan: { in: a.plans } }),
    ...(a.emails && { email: { in: a.emails.map((e) => e.toLowerCase()) } }),
    ...(a.joinedWithinDays && { createdAt: { gte: new Date(Date.now() - a.joinedWithinDays * DAY_MS) } }),
    ...((a.activeWithinDays || a.inactiveForDays) && {
      listeningDays: {
        ...(a.activeWithinDays && { some: { day: { gte: dayAgo(a.activeWithinDays) } } }),
        ...(a.inactiveForDays && { none: { day: { gte: dayAgo(a.inactiveForDays) } } }),
      },
    }),
  }
}
