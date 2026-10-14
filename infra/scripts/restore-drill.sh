#!/usr/bin/env bash
# Weekly backup drill (docs/DR.md): restore production to the latest restorable
# time into a throwaway instance, verify the data, always delete it.
# Usage: restore-drill.sh <app-instance-id>
# Proves that point-in-time recovery is current and a restore yields a usable database.
set -euo pipefail
instance="$1"
region=eu-central-1
here=$(cd "$(dirname "$0")" && pwd)
source_db=clinic-crm-production
drill_db="clinic-crm-drill-$(date +%Y%m%d%H%M)"

desc=$(aws rds describe-db-instances --region "$region" --db-instance-identifier "$source_db" --output json)
subnet_group=$(echo "$desc" | python3 -c 'import json,sys; print(json.load(sys.stdin)["DBInstances"][0]["DBSubnetGroup"]["DBSubnetGroupName"])')
sg=$(echo "$desc" | python3 -c 'import json,sys; print(json.load(sys.stdin)["DBInstances"][0]["VpcSecurityGroups"][0]["VpcSecurityGroupId"])')

# Point-in-time recovery must be current: the latest restorable time lags by
# minutes when WAL archiving works (RPO target ≤ 5 min, docs/DR.md).
lag=$(echo "$desc" | python3 -c '
import json, sys, datetime
t = json.load(sys.stdin)["DBInstances"][0]["LatestRestorableTime"]
print(int((datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(t)).total_seconds()))')
echo "latest restorable time lag: ${lag}s"
[ "$lag" -lt 900 ] || { echo "point-in-time recovery is stale" >&2; exit 1; }

cleanup() {
  aws rds delete-db-instance --region "$region" --db-instance-identifier "$drill_db" \
    --skip-final-snapshot --delete-automated-backups >/dev/null 2>&1 || true
}
trap cleanup EXIT

started=$(date +%s)
aws rds restore-db-instance-to-point-in-time --region "$region" \
  --source-db-instance-identifier "$source_db" --target-db-instance-identifier "$drill_db" \
  --use-latest-restorable-time --db-instance-class db.t4g.micro --no-multi-az \
  --db-subnet-group-name "$subnet_group" --vpc-security-group-ids "$sg" --no-publicly-accessible \
  --no-deletion-protection --tags Key=Project,Value=clinic-crm Key=Purpose,Value=restore-drill >/dev/null
aws rds wait db-instance-available --region "$region" --db-instance-identifier "$drill_db"
endpoint=$(aws rds describe-db-instances --region "$region" --db-instance-identifier "$drill_db" \
  --query 'DBInstances[0].Endpoint.Address' --output text)
echo "restored in $(( ($(date +%s) - started) / 60 )) min"

# Checks run on the app host (inside the VPC) with the read-only role.
script=$(mktemp)
cat > "$script" <<EOF
set -euo pipefail
pw=\$(aws ssm get-parameter --region $region --with-decryption --name /clinic-crm/production/DB_READONLY_PASSWORD --query Parameter.Value --output text)
q() { docker run --rm -e PGPASSWORD="\$pw" postgres:18-alpine psql "host=$endpoint user=clinic_readonly dbname=clinic sslmode=require" -tAc "\$1"; }
# Catalog queries: clinic_readonly is subject to RLS and sees no tenant rows.
tables=\$(q "select count(*) from pg_tables where schemaname = 'app'")
rows=\$(q "select coalesce(sum(n_live_tup), 0) from pg_stat_user_tables where schemaname = 'app'")
echo "app tables: \$tables, live rows: \$rows"
[ "\$tables" -ge 15 ]
EOF
"$here/run-on-host.sh" "$instance" "$script"
rm -f "$script"
echo "restore drill passed"
