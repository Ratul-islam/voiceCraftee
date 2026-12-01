import type { FastifyReply, FastifyRequest } from 'fastify'
import { sendSuccess } from '../../utils/responses.js'
import type { ProblemReportBody, ProblemReportParams } from './problem-reports.schema.js'
import type { ProblemReportsService } from './problem-reports.service.js'

export class ProblemReportsController {
  constructor(private readonly problemReportsService: ProblemReportsService) {}

  report = async (request: FastifyRequest<{ Body: ProblemReportBody }>, reply: FastifyReply) => {
    await this.problemReportsService.report(request.user.sub, request.body)
    return sendSuccess(reply, { statusCode: 201, message: 'Thanks for telling us' })
  }

  open = async (request: FastifyRequest, reply: FastifyReply) => {
    return sendSuccess(reply, { data: { items: await this.problemReportsService.open(request.user.sub) } })
  }

  resolve = async (request: FastifyRequest<{ Params: ProblemReportParams }>, reply: FastifyReply) => {
    await this.problemReportsService.resolve(request.user.sub, request.params.id)
    return sendSuccess(reply, { message: 'Done' })
  }
}
