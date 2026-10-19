/**
 * The four kinds of notification. Each has its own switch in the app (a column on
 * UserPreference) and its own Android channel, so listeners can also silence one
 * kind in their phone's settings.
 */
export const NOTIFICATION_KINDS = ['offers', 'updates', 'reminders', 'community'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export const KIND_SWITCH = {
  offers: 'notifyOffers',
  updates: 'notifyUpdates',
  reminders: 'notifyReminders',
  community: 'notifyCommunity',
} as const satisfies Record<NotificationKind, string>

/** One notification to send: what it says, where a tap goes, and what stops it going twice */
export interface NoticeInput {
  kind: NotificationKind
  /** What it's about ("export-ready", "minutes-low"), for the inbox and for counting */
  topic: string
  title: string
  body: string
  /** A path in the app ("/plans", "/listen?doc=…") or a web page */
  url?: string | null
  /** The same key for the same listener is sent once */
  dedupeKey?: string | null
}

/** The time zone of listeners whose phone never said (most are in Bangladesh) */
export const DEFAULT_TIME_ZONE = 'Asia/Dhaka'

/** Local hours the scheduled notifications go out at: reminders in the evening, news in the morning */
export const EVENING_HOUR = 19
export const MORNING_HOUR = 10
