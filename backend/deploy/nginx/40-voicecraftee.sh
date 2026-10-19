#!/bin/sh
# Runs as nginx starts (the image runs /docker-entrypoint.d/*.sh first). Uses the HTTPS setup once
# the certificate exists, else the HTTP-only one Let's Encrypt's first check needs, with the domains
# filled in. deploy.sh restarts nginx after the first certificate, so it switches over.
set -eu

if [ -f /etc/letsencrypt/live/voicecraftee/fullchain.pem ]; then
  setup=https
else
  setup=bootstrap
fi
envsubst '${SITE_DOMAIN} ${API_DOMAIN}' < "/etc/nginx/voicecraftee/$setup.conf" > /etc/nginx/conf.d/default.conf
echo "voicecraftee: $setup setup for $SITE_DOMAIN, www.$SITE_DOMAIN and $API_DOMAIN"

# Reload every 6 hours, so a certificate certbot renewed is put to use
(while sleep 21600; do nginx -s reload; done) &
