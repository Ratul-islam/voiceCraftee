#!/usr/bin/env bash
# Deploys the backend and the landing page to your VM with Docker, from your computer:
#   backend/deploy/deploy.sh                 everything: copy, build on the VM, migrate, restart, HTTPS
#   backend/deploy/deploy.sh site            just the landing page (built here, copied over)
#   backend/deploy/deploy.sh logs            follow the API's logs (Ctrl-C to stop)
#   backend/deploy/deploy.sh status          containers, memory and disk on the VM
#   backend/deploy/deploy.sh rollback        back to the API image before the last deploy (migrations stay)
#   backend/deploy/deploy.sh kokoro-speed    time one full part on the VM's Kokoro
# Settings come from backend/.env.production: DEPLOY_HOST, SITE_DOMAIN and API_DOMAIN, then the
# app's own. See "Google Cloud VM with Docker" in DEPLOY.md.
set -euo pipefail

backend=$(cd "$(dirname "$0")/.." && pwd)
repo=$(dirname "$backend")
env_file=$backend/.env.production
dir=/opt/voicecraftee

die() { echo "deploy: $*" >&2; exit 1; }
step() { printf '\n→ %s\n' "$*"; }

[ -f "$env_file" ] || die "$env_file is missing (see DEPLOY.md)"

# One value from .env.production, without its quotes
setting() {
  { grep -E "^$1=" "$env_file" || true; } | tail -n 1 | cut -d= -f2- | sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/"
}

host=$(setting DEPLOY_HOST)
site_domain=$(setting SITE_DOMAIN)
api_domain=$(setting API_DOMAIN)
[ -n "$host" ] || die "set DEPLOY_HOST in $env_file (e.g. you@34.84.10.20)"
[ -n "$site_domain" ] || die "set SITE_DOMAIN in $env_file (e.g. example.com)"
[ -n "$api_domain" ] || die "set API_DOMAIN in $env_file (e.g. api.example.com)"

on_vm() { ssh "$host" "cd $dir && $1"; }

build_site() {
  step "Building the landing page"
  node "$repo/site/build.mjs" "$site_domain"
}
# nginx serves the new files as soon as they land
copy_site() { rsync -az --delete "$repo/site/dist/" "$host:$dir/site/"; }

case "${1:-deploy}" in
  deploy) ;;
  site)
    build_site
    copy_site
    echo "Landing page updated: https://$site_domain"
    exit ;;
  logs) exec ssh -t "$host" "cd $dir && docker compose logs -f --tail 200 api" ;;
  status) on_vm "docker compose ps; echo; free -h; echo; df -h /"; exit ;;
  rollback)
    on_vm "docker image inspect voicecraftee-backend:previous >/dev/null 2>&1" || die "no earlier image on the VM"
    step "Starting the image from before the last deploy"
    on_vm "docker image tag voicecraftee-backend:previous voicecraftee-backend:latest && docker compose up -d --no-build --wait --wait-timeout 180 api"
    echo "Rolled back. Database migrations aren't undone."
    exit ;;
  kokoro-speed)
    [ -n "$(on_vm 'docker compose ps --status running -q kokoro')" ] \
      || die "Kokoro isn't running on the VM: set KOKORO_URL=http://kokoro:8880 in .env.production and deploy"
    step "Timing one full part (twice: the first warms Kokoro up)"
    on_vm "docker compose exec -T api node --input-type=module" <<'JS'
// About one full part: the backend splits text into parts of up to 700 characters
const text = `The rain had stopped by the time Mira reached the station, but the platform was still slick and shining under the lamps. She checked the board twice, then a third time, as if the numbers might change if she stared at them long enough. The last train north was twenty minutes late. Somewhere behind her a vendor was folding up his stall, and the smell of roasted peanuts drifted along the tracks. She pulled her coat tighter and thought about the letter in her pocket, the one she had read so many times that the creases had begun to tear. Tomorrow she would hand it back to the person who wrote it. Tonight there was nothing to do but wait.`
let took = 0
for (const run of [1, 2]) {
  const started = Date.now()
  const res = await fetch('http://kokoro:8880/v1/audio/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'kokoro', input: text, voice: 'af_heart', response_format: 'pcm', speed: 1, stream: false }),
  })
  if (!res.ok) throw new Error(`Kokoro answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const seconds = (await res.arrayBuffer()).byteLength / 48_000 // 24 kHz, 16-bit, mono
  took = (Date.now() - started) / 1000
  console.log(`Run ${run}: ${took.toFixed(1)} s to make ${seconds.toFixed(1)} s of audio (${text.length} characters)`)
}
// The backend waits 30 s for your Kokoro before it asks OpenRouter (LOCAL_KOKORO_TIMEOUT_MS)
console.log(
  took <= 15 ? 'Fast enough: keep Kokoro on the VM.'
  : took < 30 ? 'Slow: listeners wait, and two requests at once would pass the 30 s cutoff.'
  : 'Too slow: every part passes the 30 s cutoff and goes to OpenRouter anyway. Turn Kokoro off.',
)
JS
    exit ;;
  *) die "unknown command '$1' (deploy, site, logs, status, rollback, kokoro-speed)" ;;
esac

[ "$(setting STORAGE_DRIVER)" = s3 ] || die "set STORAGE_DRIVER=s3 in $env_file: files saved inside the container are lost on the next deploy"

profiles=
[[ $(setting KOKORO_URL) == *//kokoro:* ]] && profiles=kokoro

build_site

step "Checking $host"
if ! ssh "$host" 'command -v docker >/dev/null && command -v rsync >/dev/null && test -d /opt/voicecraftee'; then
  step "First deploy: installing Docker, swap and the app folder"
  ssh "$host" 'sudo bash -s' < "$backend/deploy/setup-vm.sh"
fi

step "Copying the source and settings"
rsync -az --delete --exclude src/generated \
  "$backend"/{Dockerfile,.dockerignore,package.json,pnpm-lock.yaml,pnpm-workspace.yaml,prisma.config.ts,tsconfig.json,prisma,src,assets} \
  "$host:$dir/backend/"
rsync -az "$backend/deploy/compose.yml" "$host:$dir/"
rsync -az --delete "$backend/deploy/nginx/" "$host:$dir/nginx/"
copy_site
ssh "$host" "umask 077 && cat > $dir/backend.env" < "$env_file"
printf 'SITE_DOMAIN=%s\nAPI_DOMAIN=%s\nCOMPOSE_PROFILES=%s\n' "$site_domain" "$api_domain" "$profiles" | ssh "$host" "cat > $dir/.env"

# The Vertex AI key file, readable only by the API container's user (uid 1000)
vertex=$(setting VERTEX_KEY)
if [[ $vertex == /run/secrets/* ]]; then
  key=$backend/$(basename "$vertex")
  [ -f "$key" ] || die "VERTEX_KEY is $vertex, but $key isn't there to upload"
  ssh "$host" "tmp=\$(mktemp) && cat > \$tmp && sudo install -o 1000 -g 1000 -m 600 \$tmp $dir/secrets/$(basename "$vertex") && rm \$tmp" < "$key"
fi

step "Building on the VM (a minute or two; the first time longer)"
on_vm "docker image tag voicecraftee-backend:latest voicecraftee-backend:previous 2>/dev/null || true; docker compose build api migrate"

step "Applying database migrations"
on_vm "docker compose run --rm migrate"

step "Starting${profiles:+ (with Kokoro)}"
on_vm "docker compose up -d --remove-orphans --wait --wait-timeout 300"
[ -n "$profiles" ] || on_vm "docker compose rm -sf kokoro >/dev/null 2>&1 || true"
# Old images and week-old build cache; the newest cache stays so the next build is quick
on_vm "docker image prune -f >/dev/null && docker builder prune -f --filter until=168h >/dev/null"

# One certificate for all three names. Let's Encrypt checks each over HTTP, through nginx; once the
# certificate exists this does nothing until it's due (certbot's container renews it after that)
step "HTTPS certificate for $site_domain, www.$site_domain and $api_domain"
had_cert=$(on_vm "docker compose exec -T certbot test -f /etc/letsencrypt/live/voicecraftee/fullchain.pem && echo yes || true")
if ! on_vm "docker compose run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/certbot --cert-name voicecraftee -d $site_domain -d www.$site_domain -d $api_domain --agree-tos --register-unsafely-without-email --non-interactive --keep-until-expiring --expand"; then
  echo "Let's Encrypt couldn't check the domains. Make sure $site_domain, www.$site_domain and $api_domain" >&2
  echo "all have A records pointing at the VM, that HTTP traffic is allowed, then deploy again." >&2
  die "no HTTPS certificate yet (the API and the site run, on HTTP only)"
fi
# The first certificate needs a restart, which switches nginx from the HTTP-only setup to HTTPS
if [ "$had_cert" = yes ]; then
  on_vm "docker compose exec -T nginx nginx -s reload"
else
  on_vm "docker compose restart nginx"
fi

step "Checking https://$api_domain and https://$site_domain"
for _ in $(seq 1 12); do
  if curl -fsS --max-time 5 -o /dev/null "https://$api_domain/api/v1/health" && curl -fsS --max-time 5 -o /dev/null "https://$site_domain/"; then
    printf '\nDeployed: https://%s, and the API at https://%s/api/v1\n' "$site_domain" "$api_domain"
    exit 0
  fi
  sleep 5
done
echo
echo "Everything runs on the VM, but https://$api_domain or https://$site_domain doesn't answer from here yet."
echo "nginx's log: ssh $host 'cd $dir && docker compose logs nginx'"
exit 1
