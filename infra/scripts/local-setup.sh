#!/usr/bin/env bash
# One-command local setup for trying the app (README.md). Safe to re-run:
# keeps an existing apps/api/.env and an existing database.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31mHATA: %s\033[0m\n' "$1" >&2; exit 1; }

step "Gereksinimler kontrol ediliyor"
command -v node >/dev/null || fail "Node.js 24 gerekli (https://nodejs.org veya: nvm install 24)"
node_major=$(node -p 'process.versions.node.split(".")[0]')
[ "$node_major" -ge 24 ] || fail "Node.js 24+ gerekli, kurulu sürüm: $(node -v)"
command -v pnpm >/dev/null || fail "pnpm gerekli: corepack enable (Node ile gelir) ya da npm i -g pnpm"
command -v docker >/dev/null || fail "Docker gerekli (Docker Desktop / OrbStack)"
docker info >/dev/null 2>&1 || fail "Docker çalışmıyor: Docker Desktop'ı açın"

step "Bağımlılıklar kuruluyor (pnpm install)"
pnpm install

step "Ortam dosyası (apps/api/.env)"
if [ -f apps/api/.env ]; then
  echo "Mevcut apps/api/.env korunuyor."
else
  key() { node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64"))'; }
  sed -e "s|^JWT_SECRET=.*|JWT_SECRET=$(key)|" \
      -e "s|^DATA_ENCRYPTION_KEY=.*|DATA_ENCRYPTION_KEY=$(key)|" \
      -e "s|^LOOKUP_HMAC_KEY=.*|LOOKUP_HMAC_KEY=$(key)|" \
      apps/api/.env.example > apps/api/.env
  echo "apps/api/.env oluşturuldu (rastgele anahtarlarla)."
fi

step "Veritabanı başlatılıyor (Postgres 18 + Valkey, Docker)"
pnpm db:up
printf "Postgres bekleniyor"
for _ in $(seq 1 60); do
  if docker compose -f infra/docker-compose.yml exec -T postgres pg_isready -U postgres -d clinic >/dev/null 2>&1; then
    ready=1; break
  fi
  printf "."; sleep 1
done
echo
[ "${ready:-}" = 1 ] || fail "Postgres 60 saniyede açılmadı: docker compose -f infra/docker-compose.yml logs postgres"

step "Derleniyor (API ve paketler)"
pnpm turbo run build --filter=@clinic/api...

step "Veritabanı tabloları oluşturuluyor (migration)"
DATABASE_MIGRATOR_URL=postgres://clinic_migrator:migrator@localhost:54320/clinic pnpm db:migrate

printf '\n\033[1;32mHazır!\033[0m Uygulamayı başlatmak için:\n\n  pnpm dev\n\nSonra tarayıcıda: http://localhost:3000\n'
