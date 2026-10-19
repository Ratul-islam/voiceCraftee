import { createHash, timingSafeEqual } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { env } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { notifications } from '../notifications/notifications.factory.js'
import { campaignBodySchema, campaignParamsSchema } from '../notifications/notifications.schema.js'
import { AdminController } from './admin.controller.js'

const digest = (value: string) => createHash('sha256').update(value).digest()

/** The team's tools sign in with ADMIN_API_KEY ("Authorization: Bearer …"); without it set, these routes are off */
async function verifyAdmin(request: FastifyRequest) {
  if (!env.ADMIN_API_KEY) throw new AppError('Admin tools aren’t set up on this server', 503, 'ADMIN_NOT_CONFIGURED')
  const given = (request.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
  if (!timingSafeEqual(digest(given), digest(env.ADMIN_API_KEY))) throw new AppError('Unauthorized', 401, 'UNAUTHORIZED')
}

/** For the team: `pnpm notify` now, a dashboard later */
const adminRoutes: FastifyPluginAsyncZod = async (app) => {
  const controller = new AdminController(notifications)
  app.addHook('preHandler', verifyAdmin)

  const limit = { rateLimit: { max: 30, timeWindow: '1 minute' } }
  app.post('/notifications/campaigns', { schema: { body: campaignBodySchema }, config: limit }, controller.createCampaign)
  app.get('/notifications/campaigns', { config: limit }, controller.listCampaigns)
  app.post('/notifications/campaigns/:id/cancel', { schema: { params: campaignParamsSchema }, config: limit }, controller.cancelCampaign)
}

export default adminRoutes
