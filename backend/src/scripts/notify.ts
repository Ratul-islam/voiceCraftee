/**
 * Sends a notification (an offer, news) to listeners from your computer, through the
 * live server's admin API. It says how many it will reach and asks before sending.
 *
 *   pnpm notify send --title "Pro at half price" --body "This week only." --open /plans
 *   pnpm notify send --title "…" --body "…" --email you@example.com      (just you, to see it first)
 *   pnpm notify send --title "…" --body "…" --to free --inactive 14 --at "2026-10-25 19:00"
 *   pnpm notify list
 *   pnpm notify cancel <campaign id>
 *
 * Who it goes to (all given must hold; none: everyone with offers switched on):
 *   --to free,plus,pro     plans          --email a@b.com    (repeatable) just these accounts
 *   --active N             listened in the last N days
 *   --inactive N           hasn't listened for N days
 *   --joined N             made their account in the last N days
 * --open: where a tap goes, a path in the app (/plans, /explore, /listen?doc=<id>) or an https:// link.
 * --at: when to send; "YYYY-MM-DD HH:mm" is Bangladesh time, or give a full ISO time with its offset.
 * --dry-run only counts; --yes doesn't ask; --local uses http://localhost and backend/.env.
 * The server and key come from backend/.env.production (API_DOMAIN, ADMIN_API_KEY), or
 * NOTIFY_API_URL and ADMIN_API_KEY in the environment.
 */
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: 'string' },
    body: { type: 'string' },
    open: { type: 'string' },
    to: { type: 'string' },
    email: { type: 'string', multiple: true },
    active: { type: 'string' },
    inactive: { type: 'string' },
    joined: { type: 'string' },
    at: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
    local: { type: 'boolean', default: false },
  },
})

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** KEY=value lines of an env file (missing file: nothing) */
function envFile(path: string) {
  try {
    return Object.fromEntries(
      readFileSync(path, 'utf8')
        .split('\n')
        .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
        .filter((m): m is RegExpMatchArray => !!m)
        .map(([, k, v]) => [k, v.replace(/^(['"])(.*)\1$/, '$2')]),
    ) as Record<string, string>
  } catch {
    return {} as Record<string, string>
  }
}

function server() {
  if (values.local) {
    const local = envFile('.env')
    return { base: `http://localhost:${process.env.PORT ?? local.PORT ?? 8000}`, key: process.env.ADMIN_API_KEY ?? local.ADMIN_API_KEY }
  }
  const prod = envFile('.env.production')
  const base = process.env.NOTIFY_API_URL ?? (prod.API_DOMAIN ? `https://${prod.API_DOMAIN}` : undefined)
  return { base, key: process.env.ADMIN_API_KEY ?? prod.ADMIN_API_KEY }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const { base, key } = server()
  if (!base) fail('No server: set API_DOMAIN in backend/.env.production, or NOTIFY_API_URL.')
  if (!key) fail('No admin key: set ADMIN_API_KEY in backend/.env.production (the same value the server has).')
  const res = await fetch(`${base}/api/v1/admin${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((e) => fail(`Couldn't reach ${base}: ${e instanceof Error ? e.message : e}`))
  const json = (await res.json().catch(() => null)) as { data?: T; message?: string } | null
  if (!res.ok) fail(`The server said no (${res.status}): ${json?.message ?? res.statusText}`)
  return json!.data as T
}

const days = (v: string | undefined, flag: string) => {
  if (v === undefined) return undefined
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) fail(`--${flag} takes a number of days`)
  return n
}

/** "2026-10-25 19:00" is Bangladesh time (UTC+6, no daylight saving); full ISO times pass as they are */
function when(v: string | undefined) {
  if (!v) return undefined
  const local = v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/)
  const iso = local ? `${local[1]}T${local[2].padStart(2, '0')}:${local[3]}:00+06:00` : v
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) fail('--at takes "YYYY-MM-DD HH:mm" (Bangladesh time) or an ISO time like 2026-10-25T13:00:00Z')
  if (at.getTime() < Date.now() - 60_000) fail('--at is in the past')
  return at.toISOString()
}

interface Campaign {
  id: string
  title: string
  status: string
  sendAt: string
  recipients: number
  pushed: number
  opened: number
}

async function send() {
  if (!values.title || !values.body) fail('Give --title and --body (see the top of src/scripts/notify.ts)')
  const audience = {
    ...(values.to && { plans: values.to.split(',').map((p) => p.trim()) }),
    ...(values.email && { emails: values.email }),
    ...(values.active && { activeWithinDays: days(values.active, 'active') }),
    ...(values.inactive && { inactiveForDays: days(values.inactive, 'inactive') }),
    ...(values.joined && { joinedWithinDays: days(values.joined, 'joined') }),
  }
  const campaign = { title: values.title, body: values.body, ...(values.open && { url: values.open }), audience, ...(values.at && { sendAt: when(values.at) }) }

  const size = await call<{ recipients: number; withPhone: number }>('POST', '/notifications/campaigns', { ...campaign, dryRun: true })
  console.log(`\n  ${values.title}\n  ${values.body}${values.open ? `\n  → opens ${values.open}` : ''}\n`)
  console.log(`Reaches ${size.recipients} listener${size.recipients === 1 ? '' : 's'} (${size.withPhone} with a phone that gets notifications; the rest see it in their inbox).`)
  if (values.at) console.log(`Sends at ${new Date(when(values.at)!).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })} Bangladesh time.`)
  if (values['dry-run'] || !size.recipients) return

  if (!values.yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const answer = await rl.question(values.at ? 'Schedule it? [y/N] ' : 'Send it now? [y/N] ')
    rl.close()
    if (!/^y(es)?$/i.test(answer.trim())) return console.log('Not sent.')
  }
  const made = await call<{ campaign: Campaign }>('POST', '/notifications/campaigns', campaign)
  console.log(`${values.at ? 'Scheduled' : 'Sending'}: campaign ${made.campaign.id}. \`pnpm notify list\` shows how it went.`)
}

async function list() {
  const campaigns = await call<Campaign[]>('GET', '/notifications/campaigns')
  if (!campaigns.length) return console.log('No campaigns yet.')
  for (const c of campaigns) {
    const at = new Date(c.sendAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })
    console.log(`${c.id}  ${c.status.padEnd(9)} ${at}  ${String(c.recipients).padStart(6)} sent  ${String(c.pushed).padStart(6)} on phones  ${String(c.opened).padStart(5)} opened  ${c.title}`)
  }
}

async function cancel() {
  const id = positionals[1] ?? fail('Which one? pnpm notify cancel <campaign id> (pnpm notify list shows the ids)')
  await call('POST', `/notifications/campaigns/${id}/cancel`)
  console.log('Cancelled.')
}

const commands: Record<string, () => Promise<void>> = { send, list, cancel }
const command = commands[positionals[0] ?? ''] ?? (() => fail('Use: pnpm notify send | list | cancel <id> (details at the top of src/scripts/notify.ts)'))
await command()
