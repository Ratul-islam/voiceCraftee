// Builds the landing page into site/dist, for nginx on the VM (backend/deploy/deploy.sh runs it).
// The legal pages and the contact address come from the app's own text
// (frontend/src/features/legal/content.ts), so the website and the app always say the same thing.
//   node site/build.mjs example.com      the domain the site is served from
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
// The AdMob account that serves the app's ads (the number in its app and ad unit IDs)
const ADMOB_PUBLISHER_ID = 'pub-1619285074964343'

let legal
try {
  legal = await import('../frontend/src/features/legal/content.ts')
} catch (e) {
  if (e.code !== 'ERR_UNKNOWN_FILE_EXTENSION' || process.env.SITE_BUILD_UNDER_TSX) throw e
  // This Node can't read TypeScript (Node 22, or a build without it), so run again under the
  // backend's tsx, which can
  const tsx = join(here, '../backend/node_modules/.bin/tsx')
  const run = spawnSync(tsx, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, SITE_BUILD_UNDER_TSX: '1' } })
  if (run.error) console.error(`site/build.mjs needs ${tsx}: run pnpm install in backend/`)
  process.exit(run.status ?? 1)
}
const { LAST_UPDATED, LEGAL, SUPPORT_EMAIL: APP_EMAIL } = legal

const domain = process.argv[2]
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain ?? '')) {
  console.error('Usage: node site/build.mjs <domain>, e.g. example.com')
  process.exit(1)
}

// The app's address; support@<domain> while the app still has the placeholder
const SUPPORT_EMAIL = APP_EMAIL.includes('@') ? APP_EMAIL : `support@${domain}`
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.voicecraftee.app'
const src = join(here, 'src')
const out = join(here, 'dist')

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const fill = (html) => html.replaceAll('{{SUPPORT_EMAIL}}', SUPPORT_EMAIL).replaceAll('{{PLAY_URL}}', PLAY_URL)

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
cpSync(join(src, 'images'), join(out, 'images'), { recursive: true })
cpSync(join(src, 'fonts'), join(out, 'fonts'), { recursive: true })
const css = readFileSync(join(src, 'styles.css'))
writeFileSync(join(out, 'styles.css'), css)
// The stylesheet's link changes with its content, so browsers can keep it for a week (see nginx)
const cssVersion = createHash('sha256').update(css).digest('hex').slice(0, 10)

/** A whole page: the shared header and footer around `body` */
function layout({ title, description, path, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="https://${domain}${path}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="https://${domain}${path}">
<meta property="og:image" content="https://${domain}/images/icon-512.png">
<meta name="theme-color" content="#f5f3ff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#10112a" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/images/favicon.png" sizes="48x48">
<link rel="apple-touch-icon" href="/images/icon-180.png">
<link rel="stylesheet" href="/styles.css?v=${cssVersion}">
</head>
<body>
<header class="top">
  <div class="wrap top-inner">
    <a class="brand" href="/"><img src="/images/icon-96.webp" width="36" height="36" alt=""><span>voice<span class="craftee">Craftee</span></span></a>
    <a class="btn btn-sm" href="${PLAY_URL}">Get the app</a>
  </div>
</header>
<main class="wrap">
${fill(body)}
</main>
<footer class="foot">
  <div class="wrap">
    <nav aria-label="About voiceCraftee">
      <a href="/privacy">Privacy policy</a>
      <a href="/terms">Terms of service</a>
      <a href="/community">Community rules</a>
      <a href="/delete-account">Delete your account</a>
    </nav>
    <p>Questions? <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></p>
    <p>© ${new Date().getFullYear()} voiceCraftee. Google Play is a trademark of Google LLC.</p>
  </div>
</footer>
</body>
</html>
`
}

const pages = [
  {
    file: 'index.html',
    path: '/',
    title: 'voiceCraftee: AI Voiceover',
    description: 'Turn PDFs, scanned pages, articles and scripts into natural speech, in Bangla, English and 9 more languages. Listen on the go or make voiceovers for your videos.',
    body: readFileSync(join(src, 'pages/index.html'), 'utf8'),
  },
  {
    file: 'delete-account.html',
    path: '/delete-account',
    title: 'Delete your account · voiceCraftee',
    description: 'How to close your voiceCraftee account, and what is deleted.',
    body: readFileSync(join(src, 'pages/delete-account.html'), 'utf8'),
  },
  {
    file: '404.html',
    path: '/404',
    title: 'Page not found · voiceCraftee',
    description: 'This page does not exist.',
    body: readFileSync(join(src, 'pages/404.html'), 'utf8'),
  },
]

// The address in the legal text becomes a link
const linkEmail = (html) => html.replaceAll(APP_EMAIL, `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`)

for (const [id, doc] of Object.entries(LEGAL)) {
  const sections = doc.sections.map((s) => ({ ...s, id: slug(s.title) }))
  const body = `<article class="page">
  <h1>${escape(doc.title)}</h1>
  <p class="meta">Last updated ${escape(LAST_UPDATED)}</p>
  <p class="intro">${linkEmail(escape(doc.intro))}</p>
  <nav class="toc" aria-label="On this page">
    <ol>
${sections.map((s) => `      <li><a href="#${s.id}">${escape(s.title)}</a></li>`).join('\n')}
    </ol>
  </nav>
${sections
  .map((s) => `  <h2 id="${s.id}">${escape(s.title)}</h2>\n${s.paragraphs.map((p) => `  <p>${linkEmail(escape(p))}</p>`).join('\n')}`)
  .join('\n')}
</article>`
  pages.push({ file: `${id}.html`, path: `/${id}`, title: `${doc.title} · voiceCraftee`, description: doc.intro, body })
}

for (const page of pages) writeFileSync(join(out, page.file), layout(page))
writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n`)
// Tells ad buyers which AdMob account may sell this app's ads (AdMob reads it from the site in the Play listing)
writeFileSync(join(out, 'app-ads.txt'), `google.com, ${ADMOB_PUBLISHER_ID}, DIRECT, f08c47fec0942fa0\n`)

console.log(`site/dist: ${pages.map((p) => p.file).join(', ')} (contact ${SUPPORT_EMAIL})`)
