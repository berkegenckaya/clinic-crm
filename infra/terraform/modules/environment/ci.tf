# Role GitHub Actions assumes for deploying this environment. Only workflows
# running in the matching GitHub Environment ("staging" / "production") can
# assume it; production additionally requires a manual approval in GitHub.

locals {
  db_arn = try(aws_db_instance.main[0].arn, "")
}

data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

resource "aws_iam_role" "deploy" {
  name = "${local.name}-github-deploy"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:${var.github_repo}:environment:${var.env}"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "deploy" {
  name = "deploy"
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      { Sid = "EcrLogin", Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Sid    = "EcrPush"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload", "ecr:PutImage",
        ]
        Resource = "arn:aws:ecr:${local.region}:${local.account_id}:repository/clinic-crm/*"
      },
      {
        Sid      = "Secrets"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:GetParameters"]
        Resource = "arn:aws:ssm:${local.region}:${local.account_id}:parameter${local.ssm_prefix}/*"
      },
      { Sid = "Kms", Effect = "Allow", Action = "kms:Decrypt", Resource = aws_kms_key.main.arn },
      {
        # Kamal's SSH (through SSM) and migrate.sh (Run Command) — this host only.
        Sid    = "HostAccess"
        Effect = "Allow"
        Action = ["ssm:StartSession", "ssm:SendCommand"]
        Resource = [
          aws_instance.app.arn,
          "arn:aws:ssm:${local.region}::document/AWS-StartSSHSession",
          "arn:aws:ssm:${local.region}::document/AWS-RunShellScript",
        ]
      },
      {
        Sid      = "HostAccessStatus"
        Effect   = "Allow"
        Action   = ["ssm:GetCommandInvocation", "ssm:TerminateSession", "ec2:DescribeInstances"]
        Resource = "*"
      },
      {
        # Staging is stopped outside office hours; a deploy starts it first.
        Sid      = "StartHost"
        Effect   = "Allow"
        Action   = ["ec2:StartInstances"]
        Resource = aws_instance.app.arn
      },
      ],
      # Snapshot right before each production migration (no staging, K-042);
      # deploy.yml keeps the last 10 and deletes older ones.
      [for st in [
        {
          Sid      = "PreDeploySnapshot"
          Effect   = "Allow"
          Action   = ["rds:CreateDBSnapshot", "rds:AddTagsToResource"]
          Resource = [local.db_arn, "arn:aws:rds:${local.region}:${local.account_id}:snapshot:${local.name}-predeploy-*"]
        },
        {
          Sid      = "PreDeploySnapshotCleanup"
          Effect   = "Allow"
          Action   = ["rds:DeleteDBSnapshot"]
          Resource = "arn:aws:rds:${local.region}:${local.account_id}:snapshot:${local.name}-predeploy-*"
        },
        { Sid = "PreDeploySnapshotStatus", Effect = "Allow", Action = ["rds:DescribeDBSnapshots"], Resource = "*" },
      ] : st if var.use_rds],
    )
  })
}

# Weekly restore drill (production): its own GitHub Environment "<env>-ops"
# without required reviewers, so the schedule never waits for an approval,
# and its own role that can only restore into and delete clinic-crm-drill-*.
resource "aws_iam_role" "drill" {
  count = var.use_rds ? 1 : 0
  name  = "${local.name}-github-drill"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:${var.github_repo}:environment:${var.env}-ops"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "drill" {
  count = var.use_rds ? 1 : 0
  name  = "restore-drill"
  role  = aws_iam_role.drill[0].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Describe", Effect = "Allow", Action = ["rds:DescribeDBInstances"], Resource = "*" },
      {
        Sid    = "Restore"
        Effect = "Allow"
        Action = ["rds:RestoreDBInstanceToPointInTime", "rds:AddTagsToResource"]
        Resource = [
          local.db_arn,
          "arn:aws:rds:${local.region}:${local.account_id}:db:clinic-crm-drill-*",
          "arn:aws:rds:${local.region}:${local.account_id}:subgrp:${local.name}",
          "arn:aws:rds:${local.region}:${local.account_id}:pg:*",
          "arn:aws:rds:${local.region}:${local.account_id}:og:*",
        ]
      },
      {
        Sid      = "Delete"
        Effect   = "Allow"
        Action   = ["rds:DeleteDBInstance"]
        Resource = "arn:aws:rds:${local.region}:${local.account_id}:db:clinic-crm-drill-*"
      },
      { Sid = "Kms", Effect = "Allow", Action = ["kms:CreateGrant", "kms:DescribeKey"], Resource = aws_kms_key.main.arn },
      {
        # Verification queries run on the app host (inside the VPC).
        Sid    = "RunOnHost"
        Effect = "Allow"
        Action = ["ssm:SendCommand"]
        Resource = [
          aws_instance.app.arn,
          "arn:aws:ssm:${local.region}::document/AWS-RunShellScript",
        ]
      },
      { Sid = "RunOnHostStatus", Effect = "Allow", Action = ["ssm:GetCommandInvocation"], Resource = "*" },
    ]
  })
}
