import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { NotificationsController } from './notifications.controller.js'
import { notifications } from './notifications.factory.js'
import {
  deviceBodySchema,
  forgetDeviceBodySchema,
  inboxQuerySchema,
  notificationParamsSchema,
  readBodySchema,
  settingsBodySchema,
} from './notifications.schema.js'

/** The listener's inbox, their phones' push tokens, and which kinds of notification they get */
const notificationsRoutes: FastifyPluginAsyncZod = async (app) => {
  const controller = new NotificationsController(notifications)
  app.addHook('preHandler', app.verifyAccess)

  app.get('/', { schema: { querystring: inboxQuerySchema } }, controller.inbox)
  app.post('/read', { schema: { body: readBodySchema } }, controller.read)
  app.post('/:id/opened', { schema: { params: notificationParamsSchema } }, controller.opened)

  // The app sends its token each time it starts signed in
  app.post('/devices', { schema: { body: deviceBodySchema }, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, controller.saveDevice)
  app.post('/devices/forget', { schema: { body: forgetDeviceBodySchema } }, controller.forgetDevice)

  app.get('/settings', controller.settings)
  app.put('/settings', { schema: { body: settingsBodySchema } }, controller.saveSettings)
}

export default notificationsRoutes
