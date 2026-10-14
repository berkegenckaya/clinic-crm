#!/usr/bin/env bash
# One-time database setup (roles, schema, extensions) — packages/db/bootstrap/bootstrap.sql.
# Usage: db-bootstrap.sh <env> <instance-id>
# Production connects as the RDS master user (password managed by RDS in
# Secrets Manager); staging connects to the Postgres accessory as "postgres".
set -euo pipefail
env="$1" instance="$2"
here=$(cd "$(dirname "$0")" && pwd)
sql_b64=$(base64 < "$here/../../packages/db/bootstrap/bootstrap.sql" | tr -d '\n')

script=$(mktemp)
trap 'rm -f "$script"' EXIT
cat > "$script" <<EOF
set -euo pipefail
p() { aws ssm get-parameter --region eu-central-1 --with-decryption --name "/clinic-crm/$env/\$1" --query Parameter.Value --output text; }
echo "$sql_b64" | base64 -d > /tmp/bootstrap.sql
if [ "$env" = production ]; then
  secret=\$(aws secretsmanager get-secret-value --region eu-central-1 --secret-id "\$(p DB_MASTER_SECRET_ARN)" --query SecretString --output text)
  admin_user=\$(echo "\$secret" | python3 -c 'import json,sys; print(json.load(sys.stdin)["username"])')
  admin_pw=\$(echo "\$secret" | python3 -c 'import json,sys; print(json.load(sys.stdin)["password"])')
  db_host=\$(p DB_HOST)
else
  admin_user=postgres; admin_pw=\$(p POSTGRES_PASSWORD); db_host=clinic-api-postgres
fi
for _ in \$(seq 1 30); do
  docker run --rm --network kamal postgres:18-alpine pg_isready -q -h "\$db_host" && break
  sleep 2
done
docker run --rm --network kamal -v /tmp/bootstrap.sql:/bootstrap.sql:ro -e PGPASSWORD="\$admin_pw" \
  postgres:18-alpine psql "host=\$db_host user=\$admin_user dbname=clinic sslmode=prefer" -v ON_ERROR_STOP=1 \
  -v db_name=clinic -v migrator_pw="\$(p DB_MIGRATOR_PASSWORD)" -v app_pw="\$(p DB_APP_PASSWORD)" \
  -v readonly_pw="\$(p DB_READONLY_PASSWORD)" -f /bootstrap.sql
rm -f /tmp/bootstrap.sql
EOF
"$here/run-on-host.sh" "$instance" "$script"
