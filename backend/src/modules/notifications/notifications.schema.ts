import { z } from 'zod'

// A path in the app, or a web page: nothing else may be opened from a notification
const link = z
  .string()
  .max(500)
  .refine((v) => /^\/[\w\-./?=&%[\]]*$/.test(v) || /^https:\/\/[^\s]+$/.test(v), 'Use a path in the app ("/plans") or an https:// link')

export const deviceBodySchema = z.object({
  token: z.string().min(10).max(200),
  platform: z.enum(['android', 'ios']),
})

export const forgetDeviceBodySchema = z.object({ token: z.string().min(10).max(200) })

export const inboxQuerySchema = z.object({
  /** Only notifications from before this moment (the last one of the page before) */
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})

export const readBodySchema = z.object({
  /** Leave out to mark them all read */
  ids: z.array(z.uuid()).max(200).optional(),
})

export const notificationParamsSchema = z.object({ id: z.uuid() })

/** The switches to change (notifications.kinds.ts) */
export const settingsBodySchema = z.object({
  offers: z.boolean().optional(),
  updates: z.boolean().optional(),
  reminders: z.boolean().optional(),
  community: z.boolean().optional(),
})

/** Who a campaign goes to; every filter given must hold. Nothing given: everyone */
export const audienceSchema = z.object({
  plans: z.array(z.enum(['free', 'plus', 'pro'])).min(1).optional(),
  /** Just these accounts, e.g. to see a campaign on your own phone first */
  emails: z.array(z.email()).min(1).max(50).optional(),
  /** Listened in the last N days */
  activeWithinDays: z.number().int().min(1).max(365).optional(),
  /** Hasn't listened for N days (or never has) */
  inactiveForDays: z.number().int().min(1).max(365).optional(),
  /** Made their account in the last N days */
  joinedWithinDays: z.number().int().min(1).max(365).optional(),
})

export const campaignBodySchema = z.object({
  // Android cuts titles at about 65 characters and the text at about 240 in the shade
  title: z.string().trim().min(1).max(65),
  body: z.string().trim().min(1).max(240),
  url: link.optional(),
  audience: audienceSchema.default({}),
  /** Later instead of now */
  sendAt: z.iso.datetime({ offset: true }).optional(),
  /** Only count who it would reach */
  dryRun: z.boolean().default(false),
})

export const campaignParamsSchema = z.object({ id: z.uuid() })

export type DeviceBody = z.infer<typeof deviceBodySchema>
export type InboxQuery = z.infer<typeof inboxQuerySchema>
export type SettingsBody = z.infer<typeof settingsBodySchema>
export type Audience = z.infer<typeof audienceSchema>
export type CampaignBody = z.infer<typeof campaignBodySchema>
