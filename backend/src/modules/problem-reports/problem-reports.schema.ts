import { z } from 'zod'

export const PROBLEM_REASONS = ['offensive', 'sexual', 'dangerous', 'wrong', 'other'] as const

export const problemReportBodySchema = z
  .object({
    reason: z.enum(PROBLEM_REASONS),
    note: z.string().trim().max(500).optional(),
    // The line it's about, when reported from the player
    documentId: z.uuid().optional(),
    chunkIndex: z.number().int().min(0).optional(),
    voiceId: z.string().max(64).optional(),
    text: z.string().trim().max(1000).optional(),
  })
  // "Something else" about nothing in particular would tell the team nothing
  .refine((body) => body.reason !== 'other' || !!body.note || !!body.text, { message: 'Please say what went wrong', path: ['note'] })

export const problemReportParamsSchema = z.object({ id: z.uuid() })

export type ProblemReportBody = z.infer<typeof problemReportBodySchema>
export type ProblemReportParams = z.infer<typeof problemReportParamsSchema>
