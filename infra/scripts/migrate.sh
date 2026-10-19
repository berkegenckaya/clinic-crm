#!/usr/bin/env bash
# Applies database migrations with the image that is about to be deployed.
# Usage: migrate.sh <env> <instance-id> <image:tag>
# Runs as a one-off container on the host as clinic_migrator; the migrator
# password is fetched on the host and is never part of the app's environment.
set -euo pipefail
env="$1" instance="$2" image="$3"
here=$(cd "$(dirname "$0")" && pwd)
registry="${image%%/*}"

script=$(mktemp)
trap 'rm -f "$script"' EXIT
cat > "$script" <<EOF
set -euo pipefail
aws ecr get-login-password --region eu-central-1 | docker login --username AWS --password-stdin $registry >/dev/null
url=\$(aws ssm get-parameter --region eu-central-1 --with-decryption --name /clinic-crm/$env/DATABASE_MIGRATOR_URL --query Parameter.Value --output text)
docker pull -q $image >/dev/null
# The script must confirm it ran: an exit code of 0 alone once hid a no-op.
out=\$(docker run --rm --network kamal -e DATABASE_MIGRATOR_URL="\$url" $image node node_modules/@clinic/db/dist/migrate.js 2>&1)
echo "\$out"
echo "\$out" | grep -q "migrations applied"
EOF
"$here/run-on-host.sh" "$instance" "$script"
