#!/usr/bin/env bash
# Production rehearsal: builds both images and runs them behind kamal-proxy
# with the routing of infra/kamal/deploy.yml + web.yml (docs/KURULUM.md).
# Usage: prod-local.sh [up|down|logs] [--no-build]
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
compose=(docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.prod-local)
cmd="${1:-up}"

# Keys survive re-runs: encrypted columns stay readable.
if [ ! -f infra/.env.prod-local ]; then
  key() { openssl rand -base64 32; }
  {
    echo "JWT_SECRET=$(key)"
    echo "DATA_ENCRYPTION_KEY=$(key)"
    echo "LOOKUP_HMAC_KEY=$(key)"
    echo "# Optional: OPENAI_API_KEY=... ASSISTANT_MODEL=gpt-5.4-nano"
  } > infra/.env.prod-local
fi

case "$cmd" in
  down) "${compose[@]}" --profile tools down; exit ;;
  logs) "${compose[@]}" logs -f api web proxy; exit ;;
  up) ;;
  *) echo "usage: $0 [up|down|logs] [--no-build]" >&2; exit 2 ;;
esac

if [ "${2:-}" != "--no-build" ]; then
  docker build -f apps/api/Dockerfile -t clinic-api:local .
  docker build -f apps/web/Dockerfile -t clinic-web:local .
fi

"${compose[@]}" up -d --wait postgres valkey
"${compose[@]}" run --rm migrate
"${compose[@]}" up -d --force-recreate api web proxy

# Same kamal-proxy options Kamal derives from the proxy: sections (minus TLS).
proxy_deploy() { "${compose[@]}" exec -T proxy kamal-proxy deploy "$@" --host=app.localhost --host=admin.localhost --forward-headers=true --deploy-timeout=60s; }
proxy_deploy clinic-api --target=api:4000 --path-prefix=/api --strip-path-prefix=false \
  --health-check-path=/api/v1/ready --target-timeout=3600s --buffer-requests=true --buffer-responses=false \
  --max-request-body=200000000
proxy_deploy clinic-web --target=web:3000 --health-check-path=/up

printf '\nHazır:\n  Klinik paneli  http://app.localhost:8090\n  Super Admin    http://admin.localhost:8090\n  Durdurmak için pnpm prod:local down\n'
