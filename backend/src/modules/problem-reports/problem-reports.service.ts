import { env } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { ProblemReportsRepository } from './problem-reports.repository.js'
import type { ProblemReportBody } from './problem-reports.schema.js'

/** What listeners tell the team about the AI's output, and the team's list of them */
export class ProblemReportsService {
  constructor(private readonly repository: ProblemReportsRepository) {}

  async report(userId: string, body: ProblemReportBody) {
    if (body.documentId && !(await this.repository.ownsDocument(userId, body.documentId))) {
      throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND')
    }
    await this.repository.create(userId, body)
  }

  async open(adminId: string) {
    await this.assertAdmin(adminId)
    const rows = await this.repository.open()
    return rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      note: r.note,
      text: r.text,
      chunkIndex: r.chunkIndex,
      voiceId: r.voiceId,
      documentTitle: r.document?.title ?? null,
      email: r.user.email,
      createdAt: r.createdAt,
    }))
  }

  async resolve(adminId: string, id: string) {
    await this.assertAdmin(adminId)
    await this.repository.resolve(id)
  }

  private async assertAdmin(userId: string) {
    const user = await this.repository.findUser(userId)
    if (!user || !env.ADMIN_EMAILS.includes(user.email.toLowerCase())) {
      throw new AppError('Only the voiceCraftee team can do that', 403, 'FORBIDDEN')
    }
  }
}
