variable "github_repo" {
  description = "owner/name of the GitHub repository allowed to assume CI roles"
  type        = string
}

variable "alert_email" {
  description = "Receives alarms, budget warnings and DMARC reports"
  type        = string
}

variable "monthly_budget_usd" {
  type    = number
  default = 100
}

variable "mail_domain" {
  description = "Domain transactional e-mail is sent from (e.g. example.com)"
  type        = string
}

variable "cloudflare_zone_id" {
  type = string
}
