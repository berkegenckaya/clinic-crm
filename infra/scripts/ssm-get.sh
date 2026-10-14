#!/usr/bin/env bash
# Prints one SecureString from SSM Parameter Store: /clinic-crm/<env>/<NAME>.
# Used by infra/kamal/secrets.* — values never touch the repository.
set -euo pipefail
env="$1" name="$2"
aws ssm get-parameter --region eu-central-1 --with-decryption \
  --name "/clinic-crm/${env}/${name}" --query Parameter.Value --output text
