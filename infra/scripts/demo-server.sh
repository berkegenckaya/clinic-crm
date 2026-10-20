#!/usr/bin/env bash
# Public demo server (K-043): the prod-local stack + DEMO_MODE + Cloudflare
# Tunnel, on a single VM (Oracle Always Free ARM). FAKE DATA ONLY.
# Setup: docs/KURULUM.md → "Demo sunucusu".
# Usage: demo-server.sh [up|down|logs|url|reset] [--no-build]
#   up     build images, migrate, start, create the demo account + demo data
#   url    print the public address (quick tunnel)
#   reset  wipe every record and load fresh demo data (keys are kept)
#   sentry-test  send a test error from the API to Sentry
# Local rehearsal without exposing this machine: DEMO_NO_TUNNEL=1 DEMO_PROXY_PORT=8091
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
env_file=infra/.env.demo
compose=(docker compose -f infra/docker-compose.prod.yml -f infra/docker-compose.demo.yml --env-file "$env_file")
cmd="${1:-up}"

# Keys survive re-runs: encrypted columns stay readable.
if [ ! -f "$env_file" ]; then
  key() { openssl rand -base64 32; }
  {
    echo "JWT_SECRET=$(key)"
    echo "DATA_ENCRYPTION_KEY=$(key)"
    echo "LOOKUP_HMAC_KEY=$(key)"
    echo "# Fixed address on your domain (Cloudflare Zero Trust → Tunnels); empty = quick tunnel"
    echo "CLOUDFLARE_TUNNEL_TOKEN="
    echo "# e.g. https://demo.example.com (only used in e-mail links, which are logged)"
    echo "DEMO_ORIGIN="
    echo "# AI assistant: a key from a separate OpenAI project with a monthly budget; empty = off"
    echo "OPENAI_API_KEY="
    echo "# Billable tokens per month for the demo clinic (default 3000000)"
    echo "ASSISTANT_MONTHLY_TOKENS="
    echo "# Sentry (EU) DSNs for the API and web projects; empty = off. WEB_SENTRY_DSN needs a rebuild (up)"
    echo "SENTRY_DSN="
    echo "WEB_SENTRY_DSN="
  } > "$env_file"
  chmod 600 "$env_file"
fi
# shellcheck disable=SC1090
. "$env_file"
named_hint="Cloudflare'de tanımladığınız adres"
tunnel_profile=quick
tunnel_service=tunnel-quick
if [ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]; then
  tunnel_profile=named
  tunnel_service=tunnel
fi

public_url() {
  "${compose[@]}" --profile quick logs tunnel-quick 2>/dev/null \
    | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1
}

psql_() { "${compose[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d clinic "$@"; }

seed() {
  # Demo account (same signup as `pnpm local:demo`), from inside the API container.
  "${compose[@]}" exec -T -e API_URL=http://localhost:4000/api/v1 api \
    node --input-type=module - < infra/scripts/local-demo.mjs
  local patients
  patients=$(psql_ -tAc "select count(*) from app.patients p join app.memberships m
    on m.clinic_id = p.clinic_id join app.users u on u.id = m.user_id
    where u.email = 'demo@klinik.test'")
  if [ "$patients" = "0" ]; then
    psql_ -q -f - < infra/scripts/demo-data.sql
  else
    echo "Demo kliniğinde zaten veri var; demo veri yüklenmedi."
  fi
}

case "$cmd" in
  down) "${compose[@]}" --profile quick --profile named --profile tools down; exit ;;
  logs) "${compose[@]}" --profile "$tunnel_profile" logs -f api web proxy "$tunnel_service"; exit ;;
  url)
    if [ "$tunnel_profile" = named ]; then echo "${DEMO_ORIGIN:-$named_hint}"
    else public_url || echo "Adres henüz yok; birkaç saniye sonra tekrar deneyin." >&2; fi
    exit ;;
  reset)
    # Truncates every clinic table (also the demo account; Super Admin accounts
    # stay), then seeds again.
    psql_ -q -c "do \$\$ declare t text; begin
      select string_agg(format('app.%I', tablename), ', ') into t from pg_tables
      where schemaname = 'app' and tablename not like 'audit_log_%'
        and tablename not in ('platform_admins', 'platform_sessions');
      execute 'truncate ' || t || ' cascade'; end \$\$"
    "${compose[@]}" exec -T valkey valkey-cli flushall >/dev/null
    seed
    exit ;;
  sentry-test)
    # Same SDK setup as the running API (instrument.ts), so scrubbing applies too.
    "${compose[@]}" exec -T api node --import ./dist/instrument.js --input-type=module -e '
      import * as Sentry from "@sentry/nestjs"
      if (!Sentry.getClient()) { console.error("SENTRY_DSN yok (infra/.env.demo), Sentry kapalı."); process.exit(1) }
      const id = Sentry.captureException(new Error("Sentry demo test (API)"))
      await Sentry.flush(10000)
      console.log("Gönderildi: " + id)'
    exit ;;
  up) ;;
  *) echo "usage: $0 [up|down|logs|url|reset|sentry-test] [--no-build]" >&2; exit 2 ;;
esac

if [ "${2:-}" != "--no-build" ]; then
  docker build -f apps/api/Dockerfile -t clinic-api:local .
  docker build -f apps/web/Dockerfile -t clinic-web:local \
    --build-arg NEXT_PUBLIC_SENTRY_DSN="${WEB_SENTRY_DSN:-}" --build-arg NEXT_PUBLIC_SENTRY_ENVIRONMENT=demo .
fi

"${compose[@]}" up -d --wait postgres valkey
"${compose[@]}" run --rm migrate
"${compose[@]}" up -d --force-recreate api web proxy

# Same kamal-proxy options as prod-local.sh; the tunnel sends Host: app.localhost.
proxy_deploy() { "${compose[@]}" exec -T proxy kamal-proxy deploy "$@" --host=app.localhost --forward-headers=true --deploy-timeout=60s; }
proxy_deploy clinic-api --target=api:4000 --path-prefix=/api --strip-path-prefix=false \
  --health-check-path=/api/v1/ready --target-timeout=3600s --buffer-requests=true --buffer-responses=false \
  --max-request-body=200000000
proxy_deploy clinic-web --target=web:3000 --health-check-path=/up

seed
if [ "${DEMO_NO_TUNNEL:-}" = 1 ]; then
  echo "Tünel başlatılmadı (DEMO_NO_TUNNEL=1): http://127.0.0.1:${DEMO_PROXY_PORT:-8090} (Host: app.localhost)"
  exit
fi
"${compose[@]}" --profile "$tunnel_profile" up -d "$tunnel_service"

url=""
if [ "$tunnel_profile" = quick ]; then
  for _ in $(seq 1 30); do
    url=$(public_url || true)
    [ -n "$url" ] && break
    sleep 2
  done
else
  url=${DEMO_ORIGIN:-$named_hint}
fi

printf '\nDemo hazır:\n  Adres   %s\n  Giriş   demo@klinik.test / DemoKlinik2026!\n' "${url:-bulunamadı, infra/scripts/demo-server.sh url}"
printf '  Veriyi sıfırlamak için  infra/scripts/demo-server.sh reset\n'
