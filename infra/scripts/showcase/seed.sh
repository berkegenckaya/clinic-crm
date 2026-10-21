#!/usr/bin/env bash
# Creates the two FAKE showcase clinics in the LOCAL dev database (K-047):
# dental = demo-data.sql with 60 patients, vet = seed-vet.mjs. Then
# `pnpm showcase:capture` writes their API responses for the showcase build.
# Needs the dev stack (pnpm db:up) and the API on :4000 with DEMO_MODE=true.
set -euo pipefail
cd "$(dirname "$0")/../../.."
API=${API_URL:-http://localhost:4000/api/v1}
DIR=infra/scripts/showcase
psql_() { docker compose -f infra/docker-compose.yml exec -T postgres psql -U postgres -d clinic -q "$@"; }

# signup <clinic> <owner> <email> <password> <vertical>: 0 = new account, 1 = already there.
signup() {
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/auth/signup" -H 'content-type: application/json' \
    -d "{\"clinicName\":\"$1\",\"fullName\":\"$2\",\"email\":\"$3\",\"password\":\"$4\",\"vertical\":\"$5\"}")
  case $code in
    201) return 0 ;;
    409) echo "$3 zaten var, atlandı." && return 1 ;;
    *) echo "Kayıt başarısız ($3): HTTP $code" >&2 && exit 1 ;;
  esac
}

if signup "Gülüş Ağız ve Diş Sağlığı Polikliniği" "Dr. Deniz Aksoy" vitrin-dis@klinik.test 'VitrinDis2026!x' dental; then
  sed 's/n_pat constant int := 260/n_pat constant int := 60/' infra/scripts/demo-data.sql |
    psql_ -v email=vitrin-dis@klinik.test -f -
  node $DIR/seed-messages.mjs vitrin-dis@klinik.test 'VitrinDis2026!x'
  psql_ -v email=vitrin-dis@klinik.test -f - < $DIR/backdate.sql
fi

if signup "Patiler Veteriner Kliniği" "Vet. Hek. Deniz Aksoy" vitrin-vet@klinik.test 'VitrinVet2026!x' vet; then
  psql_ -v email=vitrin-vet@klinik.test -f - < $DIR/vet-team.sql
  node $DIR/seed-vet.mjs vitrin-vet@klinik.test 'VitrinVet2026!x'
  node $DIR/seed-messages.mjs vitrin-vet@klinik.test 'VitrinVet2026!x'
  psql_ -v email=vitrin-vet@klinik.test -f - < $DIR/backdate.sql
fi
