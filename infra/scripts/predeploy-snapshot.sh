#!/usr/bin/env bash
# Manual RDS snapshot right before a production migration (K-042: there is no
# staging to try migrations on first). Keeps the newest 10 of these snapshots;
# point-in-time recovery (docs/DR.md) covers everything in between.
# Usage: predeploy-snapshot.sh <env>
set -euo pipefail
db="clinic-crm-$1"
prefix="$db-predeploy-"
id="$prefix$(date -u +%Y%m%d%H%M%S)"

aws rds create-db-snapshot --db-instance-identifier "$db" --db-snapshot-identifier "$id" >/dev/null
aws rds wait db-snapshot-available --db-instance-identifier "$db" --db-snapshot-identifier "$id"
echo "snapshot: $id"

old=$(aws rds describe-db-snapshots --db-instance-identifier "$db" --snapshot-type manual \
  --query "sort_by(DBSnapshots[?starts_with(DBSnapshotIdentifier, '$prefix')], &SnapshotCreateTime)[:-10].DBSnapshotIdentifier" \
  --output text)
for snapshot in $old; do
  [ "$snapshot" = None ] && continue
  aws rds delete-db-snapshot --db-snapshot-identifier "$snapshot" >/dev/null
  echo "deleted: $snapshot"
done
