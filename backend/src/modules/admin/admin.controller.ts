import type { FastifyReply, FastifyRequest } from 'fastify'
import { sendSuccess } from '../../utils/responses.js'
import type { CampaignBody } from '../notifications/notifications.schema.js'
import type { NotificationsService } from '../notifications/notifications.service.js'

export class AdminController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** Sends (or schedules) a campaign; with dryRun, only says who it would reach */
  createCampaign = async (request: FastifyRequest<{ Body: CampaignBody }>, reply: FastifyReply) => {
    const body = request.body
    if (body.dryRun) return sendSuccess(reply, { data: await this.notificationsService.audienceSize(body.audience) })
    const data = await this.notificationsService.createCampaign(body)
    request.log.info({ campaignId: data.campaign.id, recipients: data.recipients }, 'campaign created')
    return sendSuccess(reply, { message: 'Campaign scheduled', data, statusCode: 201 })
  }

  listCampaigns = async (_request: FastifyRequest, reply: FastifyReply) => {
    return sendSuccess(reply, { data: await this.notificationsService.listCampaigns() })
  }

  cancelCampaign = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    return sendSuccess(reply, { message: 'Campaign cancelled', data: await this.notificationsService.cancelCampaign(request.params.id) })
  }
}
