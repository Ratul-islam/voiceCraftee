import { env } from '../config/env.js'

const SEND_URL = 'https://exp.host/--/api/v2/push/send'
const RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts'
// Expo's limits per request
const SEND_BATCH = 100
const RECEIPTS_BATCH = 1000
const RETRIES = 3

export interface PushMessage {
  to: string
  title: string
  body: string
  /** Handed to the app with the notification: where a tap goes, and which row it is */
  data: Record<string, string>
  /** Android notification channel (the app makes one per kind) */
  channelId: string
  priority?: 'default' | 'high'
}

/** What Expo said about one message: accepted (with a receipt to check later), or why not */
export type PushTicket = { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } }

export type PushReceipt = { status: 'ok' } | { status: 'error'; message: string; details?: { error?: string } }

/** "ExponentPushToken[…]", what the app's expo-notifications hands out */
export const isExpoPushToken = (token: string) => /^Expo(nent)?PushToken\[[\w-]+\]$/.test(token)

/** The phone's app was uninstalled or its token replaced: stop sending to it */
export const deviceGone = (result: PushTicket | PushReceipt) => result.status === 'error' && result.details?.error === 'DeviceNotRegistered'

async function post<T>(url: string, body: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(env.EXPO_ACCESS_TOKEN && { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })
    // Busy or briefly down: wait a little longer each time
    if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt))
      continue
    }
    const json = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null
    if (!res.ok || !json?.data) throw new Error(`Expo push ${res.status}: ${json?.errors?.map((e) => e.message).join('; ') ?? 'no response'}`)
    return json.data
  }
}

/** Sends the messages, in Expo's batches; tickets come back in the same order */
export async function sendPushes(messages: PushMessage[]): Promise<PushTicket[]> {
  const tickets: PushTicket[] = []
  for (let i = 0; i < messages.length; i += SEND_BATCH) {
    const batch = messages.slice(i, i + SEND_BATCH).map((m) => ({ ...m, sound: 'default', priority: m.priority ?? 'default' }))
    tickets.push(...(await post<PushTicket[]>(SEND_URL, batch)))
  }
  return tickets
}

/** Whether accepted messages reached the phones (Expo knows after a few minutes) */
export async function pushReceipts(ids: string[]): Promise<Record<string, PushReceipt>> {
  const receipts: Record<string, PushReceipt> = {}
  for (let i = 0; i < ids.length; i += RECEIPTS_BATCH) {
    Object.assign(receipts, await post<Record<string, PushReceipt>>(RECEIPTS_URL, { ids: ids.slice(i, i + RECEIPTS_BATCH) }))
  }
  return receipts
}
