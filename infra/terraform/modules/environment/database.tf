# Managed PostgreSQL (production). Staging runs Postgres as a Kamal accessory.

resource "aws_db_subnet_group" "main" {
  count      = var.use_rds ? 1 : 0
  name       = local.name
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_security_group" "db" {
  count       = var.use_rds ? 1 : 0
  name        = "${local.name}-db"
  description = "Postgres from the app host only"
  vpc_id      = aws_vpc.main.id
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app.id]
  }
}

resource "aws_db_parameter_group" "main" {
  count  = var.use_rds ? 1 : 0
  name   = "${local.name}-pg${var.db_engine_version}"
  family = "postgres${var.db_engine_version}"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
  # Slow queries are logged for performance work, but never with bound
  # parameter values — those are patient data (KVKK).
  parameter {
    name  = "log_min_duration_statement"
    value = "500"
  }
  parameter {
    name  = "log_parameter_max_length"
    value = "0"
  }
  parameter {
    name  = "log_parameter_max_length_on_error"
    value = "0"
  }
  parameter {
    name  = "log_statement"
    value = "none"
  }
}

resource "aws_db_instance" "main" {
  count                 = var.use_rds ? 1 : 0
  identifier            = local.name
  engine                = "postgres"
  engine_version        = var.db_engine_version
  instance_class        = var.db_instance_class
  allocated_storage     = var.db_storage_gb
  max_allocated_storage = var.db_storage_gb * 5
  storage_type          = "gp3"
  storage_encrypted     = true
  kms_key_id            = aws_kms_key.main.arn

  db_name  = "clinic"
  username = "clinic_admin"
  # Password generated, stored and rotatable by RDS in Secrets Manager.
  manage_master_user_password   = true
  master_user_secret_kms_key_id = aws_kms_key.main.arn

  db_subnet_group_name   = aws_db_subnet_group.main[0].name
  vpc_security_group_ids = [aws_security_group.db[0].id]
  parameter_group_name   = aws_db_parameter_group.main[0].name
  publicly_accessible    = false
  multi_az               = false

  backup_retention_period    = var.db_backup_retention_days
  backup_window              = "01:00-02:00" # 04:00–05:00 Istanbul
  maintenance_window         = "sun:02:30-sun:03:30"
  copy_tags_to_snapshot      = true
  deletion_protection        = true
  skip_final_snapshot        = false
  final_snapshot_identifier  = "${local.name}-final"
  auto_minor_version_upgrade = true

  performance_insights_enabled    = true
  performance_insights_kms_key_id = aws_kms_key.main.arn
  enabled_cloudwatch_logs_exports = ["postgresql"]

  tags = { Env = var.env }
}

# Disaster recovery: automated backups (incl. point-in-time) replicated to a
# second EU region (docs/DR.md).
resource "aws_kms_key" "backup_region" {
  count               = var.use_rds ? 1 : 0
  provider            = aws.backup_region
  description         = "${local.name} cross-region backup key"
  enable_key_rotation = true
}

resource "aws_db_instance_automated_backups_replication" "dr" {
  count                  = var.use_rds ? 1 : 0
  provider               = aws.backup_region
  source_db_instance_arn = aws_db_instance.main[0].arn
  kms_key_id             = aws_kms_key.backup_region[0].arn
  retention_period       = var.db_backup_retention_days
}

locals {
  db_alarms = var.use_rds ? {
    cpu     = { metric = "CPUUtilization", op = "GreaterThanThreshold", threshold = 80 }
    storage = { metric = "FreeStorageSpace", op = "LessThanThreshold", threshold = 4 * 1024 * 1024 * 1024 }
    memory  = { metric = "FreeableMemory", op = "LessThanThreshold", threshold = 150 * 1024 * 1024 }
    conns   = { metric = "DatabaseConnections", op = "GreaterThanThreshold", threshold = 150 }
  } : {}
}

resource "aws_cloudwatch_metric_alarm" "db" {
  for_each            = local.db_alarms
  alarm_name          = "${local.name}-db-${each.key}"
  namespace           = "AWS/RDS"
  metric_name         = each.value.metric
  dimensions          = { DBInstanceIdentifier = aws_db_instance.main[0].identifier }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = each.value.threshold
  comparison_operator = each.value.op
  alarm_actions       = [data.aws_sns_topic.alerts.arn]
  ok_actions          = [data.aws_sns_topic.alerts.arn]
}
