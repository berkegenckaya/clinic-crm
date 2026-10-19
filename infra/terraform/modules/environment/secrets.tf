# Runtime secrets in SSM Parameter Store (SecureString, this env's KMS key).
# Read at deploy time by Kamal (infra/kamal/secrets.*) and on the host by
# migrate.sh / db-bootstrap.sh. Generated values also live in the encrypted
# Terraform state bucket; nobody needs to see or copy them.

resource "random_password" "db" {
  for_each = toset(["migrator", "app", "readonly", "postgres"])
  length   = 40
  special  = false # embedded in connection URLs
}

resource "random_bytes" "key" {
  for_each = toset(["JWT_SECRET", "DATA_ENCRYPTION_KEY", "LOOKUP_HMAC_KEY"])
  length   = 32
}

locals {
  db_host = var.use_rds ? try(aws_db_instance.main[0].address, "") : "clinic-api-postgres"
  # Production verifies the RDS certificate (CA bundle baked into the image);
  # staging talks to the accessory over the private Docker network.
  db_tls = var.use_rds ? "sslmode=verify-full&sslrootcert=/app/rds-ca.pem" : "sslmode=disable"
  db_url = { for role in ["migrator", "app"] :
    role => "postgres://clinic_${role}:${random_password.db[role].result}@${local.db_host}:5432/clinic?${local.db_tls}"
  }

  parameters = merge(
    { for k, v in random_bytes.key : k => v.base64 },
    {
      DATABASE_URL           = local.db_url["app"]
      DATABASE_MIGRATOR_URL  = local.db_url["migrator"]
      DB_HOST                = local.db_host
      DB_MIGRATOR_PASSWORD   = random_password.db["migrator"].result
      DB_APP_PASSWORD        = random_password.db["app"].result
      DB_READONLY_PASSWORD   = random_password.db["readonly"].result
      CLOUDFLARE_ORIGIN_CERT = cloudflare_origin_ca_certificate.origin.certificate
      CLOUDFLARE_ORIGIN_KEY  = tls_private_key.origin.private_key_pem
      # SSM rejects empty values; instrument.ts ignores anything not starting with https://.
      SENTRY_DSN = var.sentry_dsn == "" ? "disabled" : var.sentry_dsn
      # env.ts treats "disabled" as no key (assistant off).
      OPENAI_API_KEY = var.openai_api_key == "" ? "disabled" : var.openai_api_key
    },
    var.use_rds ? { DB_MASTER_SECRET_ARN = try(aws_db_instance.main[0].master_user_secret[0].secret_arn, "") } : {},
    var.use_rds ? {} : { POSTGRES_PASSWORD = random_password.db["postgres"].result },
  )
}

resource "aws_ssm_parameter" "secret" {
  for_each = nonsensitive(toset(keys(local.parameters)))
  name     = "${local.ssm_prefix}/${each.key}"
  type     = "SecureString"
  key_id   = aws_kms_key.main.arn
  value    = local.parameters[each.key]
  tier     = each.key == "CLOUDFLARE_ORIGIN_CERT" ? "Advanced" : "Standard"
}
