#   terraform -chdir=infra/terraform/envs/production init -backend-config=../../backend.hcl
#   terraform -chdir=infra/terraform/envs/production plan -var-file=production.tfvars

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.68" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.28" }
    random     = { source = "hashicorp/random", version = "~> 3.9" }
    tls        = { source = "hashicorp/tls", version = "~> 4.1" }
  }
  backend "s3" {
    key          = "envs/production/terraform.tfstate"
    region       = "eu-central-1"
    encrypt      = true
    use_lockfile = true
  }
}

locals {
  tags = { Project = "clinic-crm", ManagedBy = "terraform", Stack = "production" }
}

provider "aws" {
  region = "eu-central-1"
  default_tags { tags = local.tags }
}

# Second EU region for backup replication (KVKK: data stays in the EU).
provider "aws" {
  alias  = "backup_region"
  region = "eu-west-1"
  default_tags { tags = local.tags }
}

provider "cloudflare" {}

module "env" {
  source    = "../../modules/environment"
  providers = { aws = aws, aws.backup_region = aws.backup_region }

  env               = "production"
  vpc_cidr          = "10.20.0.0/16"
  instance_type     = "t4g.medium"
  use_rds           = true
  db_instance_class = "db.t4g.small"

  app_host              = var.app_host
  admin_host            = var.admin_host
  cloudflare_zone_id    = var.cloudflare_zone_id
  deploy_ssh_public_key = var.deploy_ssh_public_key
  github_repo           = var.github_repo
  sentry_dsn            = var.sentry_dsn
  openai_api_key        = var.openai_api_key
}

output "github_ops_environment" {
  description = "Set this as a variable of the GitHub Environment 'production-ops' (no reviewers)"
  value       = { AWS_DRILL_ROLE_ARN = module.env.drill_role_arn, KAMAL_HOST = module.env.kamal_host }
}

output "github_environment" {
  description = "Set these as variables of the GitHub Environment 'production'"
  value = {
    KAMAL_HOST          = module.env.kamal_host
    AWS_DEPLOY_ROLE_ARN = module.env.deploy_role_arn
    LOG_GROUP           = module.env.log_group
    FILES_BUCKET        = module.env.files_bucket
    APP_HOST            = var.app_host
    ADMIN_HOST          = var.admin_host
  }
}
