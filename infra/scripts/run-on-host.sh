#!/usr/bin/env bash
# Runs a shell script on the app host through SSM Run Command and waits for it.
# Usage: run-on-host.sh <instance-id> <script-file>
# The script runs as root on the host and can read SSM with the instance role,
# so secrets used by it never pass through CI logs or the app container.
set -euo pipefail
instance="$1" script="$2"
region=eu-central-1

params=$(python3 -c 'import json,sys; print(json.dumps({"commands": [open(sys.argv[1]).read()], "executionTimeout": ["900"]}))' "$script")
cmd_id=$(aws ssm send-command --region "$region" --instance-ids "$instance" \
  --document-name AWS-RunShellScript --parameters "$params" \
  --query Command.CommandId --output text)

# `wait` gives up after ~100 s; poll for up to 15 minutes instead.
for _ in $(seq 1 180); do
  status=$(aws ssm get-command-invocation --region "$region" --command-id "$cmd_id" \
    --instance-id "$instance" --query Status --output text 2>/dev/null || echo Pending)
  case "$status" in
    Pending|InProgress|Delayed) sleep 5 ;;
    *) break ;;
  esac
done

aws ssm get-command-invocation --region "$region" --command-id "$cmd_id" --instance-id "$instance" \
  --query '[StandardOutputContent, StandardErrorContent]' --output text
[ "$status" = "Success" ] || { echo "remote script finished with status: $status" >&2; exit 1; }
