# Values to copy into the GitHub Environment (docs/KURULUM.md).

output "kamal_host" {
  description = "GitHub Environment variable KAMAL_HOST"
  value       = aws_instance.app.id
}

output "deploy_role_arn" {
  description = "GitHub Environment variable AWS_DEPLOY_ROLE_ARN"
  value       = aws_iam_role.deploy.arn
}

output "log_group" {
  description = "GitHub Environment variable LOG_GROUP"
  value       = aws_cloudwatch_log_group.api.name
}

output "files_bucket" {
  description = "GitHub Environment variable FILES_BUCKET"
  value       = aws_s3_bucket.files.bucket
}

output "app_ip" {
  value = aws_eip.app.public_ip
}

output "drill_role_arn" {
  description = "GitHub Environment '<env>-ops' variable AWS_DRILL_ROLE_ARN (production only)"
  value       = try(aws_iam_role.drill[0].arn, null)
}
