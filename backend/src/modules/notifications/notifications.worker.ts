import type { Job } from 'pg-boss'
import { prisma } from '../../config/db.js'
import { queue, QUEUES, type PushReceiptsJob, type SendCampaignJob } from '../../lib/queue.js'
import { notifications } from './notifications.factory.js'
import { ScheduledNotifications } from './notifications.scheduled.js'

/**
 * Sends campaigns when they're due, checks Expo's receipts for phones that are
 * gone, and hourly sends the notifications that go out at a set local time
 */
export async function startNotificationsWorker() {
  const scheduled = new ScheduledNotifications(prisma, notifications)

  await queue.work(QUEUES.sendCampaign, async ([job]: Job<SendCampaignJob>[]) => {
    await notifications.sendCampaign(job.data.campaignId)
  })

  await queue.work(QUEUES.pushReceipts, async ([job]: Job<PushReceiptsJob>[]) => {
    const gone = await notifications.checkReceipts(job.data)
    if (gone) console.log(`[notifications] forgot ${gone} phones the app is gone from`)
  })

  await queue.schedule(QUEUES.scheduledNotifications, '2 * * * *')
  await queue.work(QUEUES.scheduledNotifications, async () => {
    const sent = await scheduled.run()
    if (Object.values(sent).some(Boolean)) console.log('[notifications] scheduled', sent)
  })
}
