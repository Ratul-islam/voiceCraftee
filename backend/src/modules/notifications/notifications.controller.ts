import type { FastifyReply, FastifyRequest } from 'fastify'
import { sendSuccess } from '../../utils/responses.js'
import type { DeviceBody, InboxQuery, SettingsBody } from './notifications.schema.js'
import type { NotificationsService } from './notifications.service.js'

export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  inbox = async (request: FastifyRequest<{ Querystring: InboxQuery }>, reply: FastifyReply) => {
    return sendSuccess(reply, { data: await this.notificationsService.inbox(request.user.sub, request.query) })
  }

  read = async (request: FastifyRequest<{ Body: { ids?: string[] } }>, reply: FastifyReply) => {
    return sendSuccess(reply, { data: await this.notificationsService.markRead(request.user.sub, request.body.ids) })
  }

  opened = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    await this.notificationsService.markOpened(request.user.sub, request.params.id)
    return sendSuccess(reply)
  }

  saveDevice = async (request: FastifyRequest<{ Body: DeviceBody }>, reply: FastifyReply) => {
    await this.notificationsService.saveDevice(request.user.sub, request.body)
    return sendSuccess(reply)
  }

  forgetDevice = async (request: FastifyRequest<{ Body: { token: string } }>, reply: FastifyReply) => {
    await this.notificationsService.forgetDevice(request.user.sub, request.body.token)
    return sendSuccess(reply)
  }

  settings = async (request: FastifyRequest, reply: FastifyReply) => {
    return sendSuccess(reply, { data: await this.notificationsService.settings(request.user.sub) })
  }

  saveSettings = async (request: FastifyRequest<{ Body: SettingsBody }>, reply: FastifyReply) => {
    return sendSuccess(reply, { data: await this.notificationsService.saveSettings(request.user.sub, request.body) })
  }
}
