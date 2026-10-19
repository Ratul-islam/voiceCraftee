import type { Notification } from '../../generated/prisma/client.js'
import { deviceGone, isExpoPushToken, pushReceipts, sendPushes, type PushMessage } from '../../lib/expo-push.js'
import { queue, QUEUES, startQueue, type PushReceiptsJob } from '../../lib/queue.js'
import { AppError } from '../../utils/AppError.js'
import type { NoticeInput } from './notifications.kinds.js'
import type { NotificationsRepository } from './notifications.repository.js'
import type { Audience, CampaignBody, DeviceBody, InboxQuery, SettingsBody } from './notifications.schema.js'

// Campaigns go out this many listeners at a time
const CAMPAIGN_PAGE = 500
// Expo knows whether a push reached the phone after a few minutes
const RECEIPTS_AFTER_SEC = 15 * 60

type Pushable = Pick<Notification, 'id' | 'userId' | 'kind' | 'topic' | 'title' | 'body' | 'url'>

/**
 * Notifications: the inbox in the app, and pushes to listeners' phones through
 * Expo. Automatic ones come from the rest of the server (`notify`); offers are
 * campaigns the team writes (`pnpm notify`, later a dashboard). Every
 * notification is kept for the inbox, and pushed to the phones of listeners who
 * have that kind switched on.
 */
export class NotificationsService {
  constructor(private readonly repository: NotificationsRepository) {}

  // The app

  async saveDevice(userId: string, { token, platform }: DeviceBody) {
    if (!isExpoPushToken(token)) throw new AppError('That isn’t a push token this app makes.', 400, 'INVALID_PUSH_TOKEN')
    await this.repository.saveDevice(userId, token, platform)
  }

  async forgetDevice(userId: string, token: string) {
    await this.repository.forgetDevice(userId, token)
  }

  async inbox(userId: string, { before, limit }: InboxQuery) {
    const [items, unread] = await Promise.all([this.repository.inbox(userId, before ? new Date(before) : undefined, limit), this.repository.unreadCount(userId)])
    return {
      items: items.map((n) => ({ ...n, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })),
      unreadCount: unread,
      /** Pass as `before` for the next page; null at the end */
      nextBefore: items.length === limit ? items[items.length - 1].createdAt.toISOString() : null,
    }
  }

  async markRead(userId: string, ids?: string[]) {
    await this.repository.markRead(userId, ids)
    return { unreadCount: await this.repository.unreadCount(userId) }
  }

  async markOpened(userId: string, id: string) {
    await this.repository.markOpened(userId, id)
  }

  settings(userId: string) {
    return this.repository.settings(userId)
  }

  async saveSettings(userId: string, changes: SettingsBody) {
    await this.repository.saveSettings(userId, changes)
    return this.repository.settings(userId)
  }

  // Sending

  /** One listener, if they have this kind on; null when they don't, or already had it (its dedupe key) */
  async notify(userId: string, notice: NoticeInput) {
    if (!(await this.repository.withKindOn([userId], notice.kind)).length) return null
    const row = await this.repository.create(userId, notice)
    if (row) await this.push([row])
    return row
  }

  /** The same notification for many listeners (those with the kind on); how many got it */
  async notifyMany(userIds: string[], notice: NoticeInput) {
    if (!userIds.length) return 0
    const rows = await this.repository.createForMany(await this.repository.withKindOn(userIds, notice.kind), notice)
    await this.push(rows)
    return rows.length
  }

  /**
   * Pushes the notifications to their listeners' phones. Phones Expo says are
   * gone are forgotten; the rest are checked again once Expo has its receipts.
   * Returns how many listeners it reached at least one phone of.
   */
  private async push(rows: Pushable[]) {
    if (!rows.length) return 0
    const devices = await this.repository.devicesOf([...new Set(rows.map((r) => r.userId))])
    const phones = new Map<string, string[]>()
    for (const d of devices) phones.set(d.userId, [...(phones.get(d.userId) ?? []), d.token])

    const sent: { row: Pushable; message: PushMessage }[] = rows.flatMap((row) =>
      (phones.get(row.userId) ?? []).map((to) => ({
        row,
        message: {
          to,
          title: row.title,
          body: row.body,
          data: { id: row.id, kind: row.kind, topic: row.topic, url: row.url ?? '' },
          channelId: row.kind,
          // "It's ready" and account news are what the listener is waiting for
          priority: row.kind === 'updates' ? 'high' : 'default',
        },
      })),
    )
    if (!sent.length) return 0

    let tickets
    try {
      tickets = await sendPushes(sent.map((s) => s.message))
    } catch (e) {
      // The inbox still has them
      console.error('[notifications] push failed', e)
      return 0
    }

    const gone: string[] = []
    const reached = new Set<string>()
    const receipts: PushReceiptsJob['tickets'] = []
    tickets.forEach((ticket, i) => {
      const { row, message } = sent[i]
      if (ticket.status === 'ok') {
        reached.add(row.id)
        receipts.push({ id: ticket.id, token: message.to })
      } else if (deviceGone(ticket)) gone.push(message.to)
      else console.warn(`[notifications] Expo refused a push: ${ticket.message}`)
    })
    if (gone.length) await this.repository.forgetTokens(gone)
    if (reached.size) await this.repository.markPushed([...reached])
    if (receipts.length) {
      await startQueue()
      await queue.send(QUEUES.pushReceipts, { tickets: receipts } satisfies PushReceiptsJob, { startAfter: RECEIPTS_AFTER_SEC })
    }
    return new Set(rows.filter((r) => reached.has(r.id)).map((r) => r.userId)).size
  }

  /** Forgets the phones whose pushes Expo couldn't deliver because the app is gone from them */
  async checkReceipts({ tickets }: PushReceiptsJob) {
    const receipts = await pushReceipts(tickets.map((t) => t.id))
    const gone = tickets.filter((t) => receipts[t.id] && deviceGone(receipts[t.id])).map((t) => t.token)
    if (gone.length) await this.repository.forgetTokens(gone)
    return gone.length
  }

  // Campaigns (offers and news the team sends)

  /** Who a campaign would reach, without sending it */
  audienceSize(audience: Audience) {
    return this.repository.audienceSize(audience)
  }

  /** Saves a campaign and has it sent at `sendAt` (now if not given) */
  async createCampaign({ title, body, url, audience, sendAt }: CampaignBody) {
    const when = sendAt ? new Date(sendAt) : new Date()
    if (when.getTime() > Date.now() + 90 * 24 * 60 * 60_000) throw new AppError('Schedule it within the next 90 days.', 400, 'SEND_AT_TOO_LATE')
    const size = await this.repository.audienceSize(audience)
    if (!size.recipients) throw new AppError('Nobody matches that audience.', 400, 'EMPTY_AUDIENCE')
    const campaign = await this.repository.createCampaign({ title, body, url: url ?? null, audience, sendAt: when })
    await startQueue()
    await queue.send(QUEUES.sendCampaign, { campaignId: campaign.id }, { startAfter: when, singletonKey: campaign.id })
    return { campaign, ...size }
  }

  async cancelCampaign(id: string) {
    if (!(await this.repository.moveCampaign(id, 'SCHEDULED', { status: 'CANCELLED' }))) {
      throw new AppError('Only a campaign that hasn’t started sending can be cancelled.', 409, 'CAMPAIGN_NOT_SCHEDULED')
    }
    return this.repository.findCampaign(id)
  }

  listCampaigns(take = 30) {
    return this.repository.listCampaigns(take)
  }

  /** The background step: sends a campaign to its audience, a page at a time */
  async sendCampaign(id: string) {
    const campaign = await this.repository.findCampaign(id)
    if (!campaign) return
    // A retry of a run that stopped part-way carries on (rows already made aren't made again)
    if (campaign.status === 'SCHEDULED' && !(await this.repository.moveCampaign(id, 'SCHEDULED', { status: 'SENDING' }))) return
    if (campaign.status !== 'SCHEDULED' && campaign.status !== 'SENDING') return

    const audience = campaign.audience as Audience
    const notice: NoticeInput = { kind: 'offers', topic: 'campaign', title: campaign.title, body: campaign.body, url: campaign.url, dedupeKey: `campaign:${id}` }
    let after: string | null = null
    for (;;) {
      const page = await this.repository.audiencePage(audience, after, CAMPAIGN_PAGE)
      if (!page.length) break
      after = page[page.length - 1].id
      const rows = await this.repository.createForMany(
        page.map((u) => u.id),
        notice,
        id,
      )
      const pushed = await this.push(rows)
      await this.repository.addToCampaign(id, rows.length, pushed)
    }
    await this.repository.moveCampaign(id, 'SENDING', { status: 'SENT', sentAt: new Date() })
  }

  /** Never fails the caller: a notification is never worth breaking what it's about */
  notifyQuietly(userId: string, notice: NoticeInput) {
    return this.notify(userId, notice).catch((e) => {
      console.error(`[notifications] ${notice.topic} for ${userId} failed`, e)
      return null
    })
  }

  notifyManyQuietly(userIds: string[], notice: NoticeInput) {
    return this.notifyMany(userIds, notice).catch((e) => {
      console.error(`[notifications] ${notice.topic} for ${userIds.length} listeners failed`, e)
      return 0
    })
  }
}
