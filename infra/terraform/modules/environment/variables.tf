variable "env" {
  description = "staging | production"
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.env)
    error_message = "env must be staging or production"
  }
}

variable "vpc_cidr" {
  type = string
}

variable "instance_type" {
  description = "App host (API, worker, web, Valkey, kamal-proxy)"
  type        = string
}

variable "root_volume_gb" {
  type    = number
  default = 30
}

variable "use_rds" {
  description = "false = Postgres runs as a Kamal accessory on the app host (staging)"
  type        = bool
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.small"
}

variable "db_engine_version" {
  description = "Must match local/CI Postgres major (18). Check RDS availability before the first apply."
  type        = string
  default     = "18"
}

variable "db_storage_gb" {
  type    = number
  default = 20
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "office_hours_only" {
  description = "Stop the app host outside 08:00–20:00 Istanbul on weekdays (staging cost saving)"
  type        = bool
  default     = false
}

variable "app_host" {
  description = "Clinic panel hostname, e.g. app.example.com"
  type        = string
}

variable "admin_host" {
  description = "Super Admin hostname, e.g. admin.example.com"
  type        = string
}

variable "cloudflare_zone_id" {
  type = string
}

variable "deploy_ssh_public_key" {
  description = "Public key of the Kamal deploy user (private key is a GitHub Environment secret). SSH runs only through SSM."
  type        = string
}

variable "github_repo" {
  description = "owner/name allowed to deploy this environment"
  type        = string
}

variable "sentry_dsn" {
  type      = string
  default   = ""
  sensitive = true
}

variable "openai_api_key" {
  description = "AI assistant (K-026); empty = assistant off"
  type        = string
  default     = ""
  sensitive   = true
}
