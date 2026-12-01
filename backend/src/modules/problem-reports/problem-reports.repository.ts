import type { PrismaClient } from '../../generated/prisma/client.js'
import type { ProblemReportBody } from './problem-reports.schema.js'

export class ProblemReportsRepository {
  constructor(private readonly db: PrismaClient) {}

  findUser(userId: string) {
    return this.db.user.findUnique({ where: { id: userId }, select: { email: true } })
  }

  ownsDocument(userId: string, documentId: string) {
    return this.db.document.count({ where: { id: documentId, userId } }).then((n) => n > 0)
  }

  create(userId: string, body: ProblemReportBody) {
    return this.db.problemReport.create({ data: { userId, ...body }, select: { id: true } })
  }

  open() {
    return this.db.problemReport.findMany({
      where: { resolvedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        user: { select: { email: true } },
        document: { select: { title: true } },
      },
    })
  }

  resolve(id: string) {
    return this.db.problemReport.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date() } })
  }
}
