variable "app_host" { type = string }
variable "admin_host" { type = string }
variable "cloudflare_zone_id" { type = string }
variable "deploy_ssh_public_key" { type = string }
variable "github_repo" { type = string }

variable "sentry_dsn" {
  type      = string
  default   = ""
  sensitive = true
}

# Pass with TF_VAR_openai_api_key instead of writing it into the tfvars file.
variable "openai_api_key" {
  type      = string
  default   = ""
  sensitive = true
}
