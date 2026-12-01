import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { prisma } from '../../config/db.js'
import { ProblemReportsController } from './problem-reports.controller.js'
import { ProblemReportsRepository } from './problem-reports.repository.js'
import { problemReportBodySchema, problemReportParamsSchema } from './problem-reports.schema.js'
import { ProblemReportsService } from './problem-reports.service.js'

const reportLimit = { rateLimit: { max: 5, timeWindow: '1 minute' } }

/** Reporting something the AI made, from inside the app (Play's AI-generated content policy) */
const problemReportsRoutes: FastifyPluginAsyncZod = async (app) => {
  const controller = new ProblemReportsController(new ProblemReportsService(new ProblemReportsRepository(prisma)))

  app.addHook('preHandler', app.verifyAccess)

  app.post('/', { schema: { body: problemReportBodySchema }, config: reportLimit }, controller.report)

  // The voiceCraftee team (ADMIN_EMAILS)
  app.get('/', controller.open)
  app.post('/:id/resolve', { schema: { params: problemReportParamsSchema } }, controller.resolve)
}

export default problemReportsRoutes
