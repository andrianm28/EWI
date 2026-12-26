# Disaster recovery ELGOS (rancangan 25 Des 2026, pilihan A, pola DR etavm1 disesuaikan ELGOS):
#   1. Backup utama di Jakarta (ap-southeast-3, keputusan pemilik 25 Des): etavm2 hanya menulis ke sini.
#      Salinan kedua di bucket Singapura (main.tf) lewat replikasi S3, versioning, Object Lock GOVERNANCE
#      14 hari (tahan salah hapus/ransomware dari host; host tidak punya izin ke salinan).
#   2. Cek harian kesegaran backup di S3 (Lambda) -> peringatan SNS. Server mati tetap ketahuan
#      lewat health check Route 53 di main.tf.
#   3. Image ECR untuk api/web, supaya pemulihan tidak bergantung pada image lokal etavm2.
#   4. AMI siap pakai (EC2 Image Builder) tiap Minggu, simpan 2 versi: Ubuntu 24.04 + Docker + AWS CLI.
#      Pemulihan: nyalakan AMI di Singapura, tarik image dari ECR, pulihkan dump terakhir
#      (docs/infra/runbook-dr.md). Tidak ada server DR yang menyala (pilot light).
# Replika PostgreSQL yang selalu menyala baru dipasang saat produksi ada (rancangan, bagian produksi).
#
# Prasyarat sebelum plan/apply pertama (lihat docs/infra/runbook-dr.md, "Penerapan pertama"):
#   - Region Jakarta (ap-southeast-3) adalah opt-in: aktifkan dulu
#     `aws account enable-region --region-name ap-southeast-3`, tunggu status ENABLED.
#   - Role elgos-terraform-apply perlu izin tambahan di infra/bootstrap (blok "Dr*"): apply bootstrap dulu.
#   - Replikasi S3 hanya menyalin objek baru. Isi lama bucket Singapura (sebelum 25 Des) tidak terkunci.

provider "aws" {
  alias  = "jkt"
  region = "ap-southeast-3"
  default_tags { tags = { Project = "ELGOS", ManagedBy = "terraform" } }
}

variable "dr_lock_days" {
  type        = number
  default     = 14
  description = "Masa kunci Object Lock (GOVERNANCE) salinan backup di Jakarta."
}

variable "dr_freshness_prefixes" {
  type = map(number)
  # Batas umur (jam) backup terbaru per awalan, dicek tiap hari 09.00 WIB. staging/hourly/ (Senin-
  # Sabtu): saat dicek umurnya 0,9 jam, paling lama 14,9 jam pada Minggu; 18 jam supaya timer yang
  # mati cepat ketahuan (monitor.sh kembali ke 26 jam dan diam). Hapus awalan ini saat timer hourly
  # dimatikan (akhir pilot).
  default = {
    "staging/nightly/" = 26
    "staging/hourly/"  = 18
  }
  description = "Awalan S3 yang wajib selalu segar beserta batas umurnya (jam). Tambah prod/hourly/ (Senin-Jumat: 42 jam, Minggu pagi umurnya 39 jam) saat produksi dipasang."
}

variable "dr_ami_schedule" {
  type        = string
  default     = "cron(0 20 ? * SAT *)" # Minggu 03.00 WIB
  description = "Jadwal build AMI DR (EC2 Image Builder, UTC)."
}

# ---------------------------------------------------------------- 1. Backup utama Jakarta
resource "aws_kms_key" "backup_jkt" {
  provider                = aws.jkt
  description             = "ELGOS: enkripsi backup database (bucket utama Jakarta)"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  lifecycle { prevent_destroy = true }
}

resource "aws_kms_alias" "backup_jkt" {
  provider      = aws.jkt
  name          = "alias/elgos-backup-jkt"
  target_key_id = aws_kms_key.backup_jkt.key_id
}

resource "aws_s3_bucket" "backup_jkt" {
  provider = aws.jkt
  bucket   = "elgos-backup-jkt-${local.account}"
  lifecycle { prevent_destroy = true }
}

resource "aws_s3_bucket_versioning" "backup_jkt" {
  provider = aws.jkt
  bucket   = aws_s3_bucket.backup_jkt.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "backup_jkt" {
  provider = aws.jkt
  bucket   = aws_s3_bucket.backup_jkt.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.backup_jkt.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "backup_jkt" {
  provider                = aws.jkt
  bucket                  = aws_s3_bucket.backup_jkt.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "backup_jkt" {
  provider = aws.jkt
  bucket   = aws_s3_bucket.backup_jkt.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

# Retensi utama (masukan PK-17): per jam 7 hari, malam dan manual 30 hari, mingguan 12 minggu.
# Versi lama (tertimpa/terhapus) dibuang 7 hari kemudian.
resource "aws_s3_bucket_lifecycle_configuration" "backup_jkt" {
  provider   = aws.jkt
  bucket     = aws_s3_bucket.backup_jkt.id
  depends_on = [aws_s3_bucket_versioning.backup_jkt]
  dynamic "rule" {
    for_each = { for p in setproduct(["prod", "staging"], ["hourly", "nightly", "weekly", "manual"]) : "${p[0]}-${p[1]}" => p }
    content {
      id     = rule.key
      status = "Enabled"
      filter { prefix = "${rule.value[0]}/${rule.value[1]}/" }
      expiration { days = lookup({ hourly = 7, weekly = 84 }, rule.value[1], 30) }
      noncurrent_version_expiration { noncurrent_days = 7 }
      abort_incomplete_multipart_upload { days_after_initiation = 1 }
    }
  }
}

resource "aws_s3_bucket_policy" "backup_jkt" {
  provider = aws.jkt
  bucket   = aws_s3_bucket.backup_jkt.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "WajibTLS"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource  = [aws_s3_bucket.backup_jkt.arn, "${aws_s3_bucket.backup_jkt.arn}/*"]
        Condition = { Bool = { "aws:SecureTransport" = "false" } }
      },
      {
        Sid       = "WajibKunciBackup"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.backup_jkt.arn}/*"
        Condition = { StringNotEqualsIfExists = { "s3:x-amz-server-side-encryption-aws-kms-key-id" = aws_kms_key.backup_jkt.arn } }
      },
    ]
  })
}

# ---------------------------------------------------------------- 1b. Salinan terkunci Singapura
# Bucket Singapura (main.tf) sudah ada sejak November dan menjadi salinan. Object Lock bisa dinyalakan
# pada bucket lama yang sudah versioning; berlaku untuk objek baru.
resource "aws_s3_bucket_object_lock_configuration" "backup" {
  bucket     = aws_s3_bucket.backup.id
  depends_on = [aws_s3_bucket_versioning.backup]
  rule {
    default_retention {
      mode = "GOVERNANCE"
      days = var.dr_lock_days
    }
  }
}

data "aws_iam_policy_document" "replication_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["s3.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "backup_replication" {
  name               = "elgos-backup-replikasi"
  assume_role_policy = data.aws_iam_policy_document.replication_assume.json
}

resource "aws_iam_role_policy" "backup_replication" {
  name = "elgos-backup-replikasi"
  role = aws_iam_role.backup_replication.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetReplicationConfiguration", "s3:ListBucket"]
        Resource = aws_s3_bucket.backup_jkt.arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObjectVersionForReplication", "s3:GetObjectVersionAcl", "s3:GetObjectVersionTagging", "s3:GetObjectRetention", "s3:GetObjectLegalHold"]
        Resource = "${aws_s3_bucket.backup_jkt.arn}/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:ReplicateObject", "s3:ReplicateDelete", "s3:ReplicateTags"]
        Resource = "${aws_s3_bucket.backup.arn}/*"
      },
      {
        Effect    = "Allow"
        Action    = ["kms:Decrypt"]
        Resource  = aws_kms_key.backup_jkt.arn
        Condition = { StringLike = { "kms:ViaService" = "s3.ap-southeast-3.amazonaws.com" } }
      },
      {
        Effect    = "Allow"
        Action    = ["kms:Encrypt", "kms:GenerateDataKey"]
        Resource  = aws_kms_key.backup.arn
        Condition = { StringLike = { "kms:ViaService" = "s3.ap-southeast-1.amazonaws.com" } }
      },
    ]
  })
}

resource "aws_s3_bucket_replication_configuration" "backup_jkt" {
  provider   = aws.jkt
  bucket     = aws_s3_bucket.backup_jkt.id
  role       = aws_iam_role.backup_replication.arn
  depends_on = [aws_s3_bucket_versioning.backup, aws_s3_bucket_versioning.backup_jkt, aws_s3_bucket_object_lock_configuration.backup]
  rule {
    id     = "salinan-singapura"
    status = "Enabled"
    filter {}
    delete_marker_replication { status = "Disabled" } # hapus di sumber tidak menghapus salinan
    source_selection_criteria {
      sse_kms_encrypted_objects { status = "Enabled" }
    }
    destination {
      bucket        = aws_s3_bucket.backup.arn
      storage_class = "STANDARD"
      encryption_configuration { replica_kms_key_id = aws_kms_key.backup.arn }
    }
  }
}

# ---------------------------------------------------------------- 2. Cek kesegaran backup
data "archive_file" "backup_freshness" {
  type        = "zip"
  output_path = "${path.module}/.build/backup-freshness.zip"
  source {
    filename = "index.py"
    content  = <<-PY
      # Periksa objek terbaru di tiap awalan backup; kirim peringatan SNS bila lebih tua dari batas.
      import os, datetime, boto3
      sns = boto3.client("sns")
      def handler(event, context):
          # Bucket utama (Jakarta) dan salinan Singapura: salinan basi = replikasi rusak.
          buckets = [(os.environ["BUCKET"], "ap-southeast-3"), (os.environ["DR_BUCKET"], "ap-southeast-1")]
          now = datetime.datetime.now(datetime.timezone.utc)
          basi = []
          for bucket, region in buckets:
              s3 = boto3.client("s3", region_name=region)
              # PREFIXES: "awalan=batas_jam,awalan=batas_jam"
              for item in filter(None, os.environ["PREFIXES"].split(",")):
                  prefix, max_h = item.rsplit("=", 1)
                  max_h = float(max_h)
                  # Dump database dan arsip unggahan dicek terpisah.
                  newest = {".dump": None, "-uploads.tar.gz": None}
                  for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
                      for o in page.get("Contents", []):
                          for suf in newest:
                              if o["Key"].endswith(suf) and (newest[suf] is None or o["LastModified"] > newest[suf]):
                                  newest[suf] = o["LastModified"]
                  for suf, t in newest.items():
                      umur = None if t is None else (now - t).total_seconds() / 3600
                      if umur is None or umur > max_h:
                          basi.append(f"{bucket}/{prefix}*{suf}: {'tidak ada' if umur is None else f'terakhir {umur:.0f} jam lalu'} (batas {max_h:.0f} jam)")
          if basi:
              sns.publish(TopicArn=os.environ["TOPIC_ARN"], Subject="[ELGOS kritis] backup basi di S3",
                          Message="Backup ELGOS di S3 tidak segar:\n%s" % "\n".join(basi))
          return {"basi": basi}
    PY
  }
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "backup_freshness" {
  name               = "elgos-backup-kesegaran"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy" "backup_freshness" {
  name = "elgos-backup-kesegaran"
  role = aws_iam_role.backup_freshness.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:ListBucket"], Resource = [aws_s3_bucket.backup.arn, aws_s3_bucket.backup_jkt.arn] },
      { Effect = "Allow", Action = ["sns:Publish"], Resource = aws_sns_topic.alerts.arn },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.backup_freshness.arn}:*" },
    ]
  })
}

resource "aws_cloudwatch_log_group" "backup_freshness" {
  name              = "/aws/lambda/elgos-backup-kesegaran"
  retention_in_days = 30
}

resource "aws_lambda_function" "backup_freshness" {
  function_name    = "elgos-backup-kesegaran"
  role             = aws_iam_role.backup_freshness.arn
  runtime          = "python3.13"
  handler          = "index.handler"
  filename         = data.archive_file.backup_freshness.output_path
  source_code_hash = data.archive_file.backup_freshness.output_base64sha256
  timeout          = 60
  memory_size      = 128
  environment {
    variables = {
      BUCKET    = aws_s3_bucket.backup_jkt.bucket
      DR_BUCKET = aws_s3_bucket.backup.bucket
      PREFIXES  = join(",", [for p, jam in var.dr_freshness_prefixes : "${p}=${jam}"])
      TOPIC_ARN = aws_sns_topic.alerts.arn
    }
  }
  depends_on = [aws_cloudwatch_log_group.backup_freshness]
}

# Tiap hari 09.00 WIB (setelah backup malam 02.45 WIB).
resource "aws_cloudwatch_event_rule" "backup_freshness" {
  name                = "elgos-backup-kesegaran"
  schedule_expression = "cron(0 2 * * ? *)"
}

resource "aws_cloudwatch_event_target" "backup_freshness" {
  rule = aws_cloudwatch_event_rule.backup_freshness.name
  arn  = aws_lambda_function.backup_freshness.arn
}

resource "aws_lambda_permission" "backup_freshness" {
  statement_id  = "JadwalHarian"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.backup_freshness.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.backup_freshness.arn
}

# Lambda gagal jalan juga diberitahukan (bukan hanya backup basi).
resource "aws_cloudwatch_metric_alarm" "backup_freshness_errors" {
  alarm_name          = "elgos-backup-kesegaran-galat"
  alarm_description   = "Cek kesegaran backup ELGOS gagal berjalan."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = aws_lambda_function.backup_freshness.function_name }
  statistic           = "Sum"
  period              = 86400
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}

# ---------------------------------------------------------------- 3. ECR
resource "aws_ecr_repository" "app" {
  for_each             = toset(["elgos-api", "elgos-web"])
  name                 = each.key
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
  encryption_configuration { encryption_type = "KMS" }
}

resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Simpan 10 image terakhir"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 10 }
      action       = { type = "expire" }
    }]
  })
}

# User ops etavm2 boleh mendorong image ke kedua repo (hanya dari IP etavm2).
resource "aws_iam_user_policy" "ops_ecr" {
  name = "elgos-ops-etavm2-ecr"
  user = aws_iam_user.ops.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*", Condition = local.dari_etavm2 },
      {
        Effect    = "Allow"
        Action    = ["ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:DescribeImages"]
        Resource  = [for r in aws_ecr_repository.app : r.arn]
        Condition = local.dari_etavm2
      },
    ]
  })
}

# ---------------------------------------------------------------- 4. AMI DR (Image Builder)
resource "aws_imagebuilder_component" "elgos_host" {
  name     = "elgos-dr-host"
  platform = "Linux"
  version  = "1.0.0"
  # Komponen tidak bisa diubah: ganti `version` setiap kali `commands` berubah.
  data = yamlencode({
    schemaVersion = "1.0"
    phases = [{
      name = "build"
      steps = [{
        name   = "PasangDockerDanAlat"
        action = "ExecuteBash"
        inputs = {
          commands = [
            "set -eux",
            "export DEBIAN_FRONTEND=noninteractive",
            "apt-get update",
            "apt-get -y upgrade",
            "apt-get install -y docker.io docker-compose-v2 postgresql-client-16 unzip jq git",
            "curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o /tmp/awscli.zip",
            "unzip -q /tmp/awscli.zip -d /tmp && /tmp/aws/install && rm -rf /tmp/aws /tmp/awscli.zip",
            "systemctl enable docker",
            "install -d -m 750 /srv/elgos-staging /srv/elgos-prod",
          ]
        }
      }]
    }]
  })
}

resource "aws_imagebuilder_image_recipe" "elgos_host" {
  name    = "elgos-dr-host"
  version = "1.0.0"
  # Image induk terkelola: tiap build memakai Ubuntu 24.04 terbaru tanpa mengganti resep.
  parent_image = "arn:${data.aws_partition.this.partition}:imagebuilder:ap-southeast-1:aws:image/ubuntu-server-24-lts-x86/x.x.x"
  component { component_arn = aws_imagebuilder_component.elgos_host.arn }
  block_device_mapping {
    device_name = "/dev/sda1"
    ebs {
      volume_size           = 30
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }
  lifecycle { create_before_destroy = true }
}

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "imagebuilder" {
  name               = "elgos-dr-imagebuilder"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "imagebuilder" {
  for_each   = toset(["EC2InstanceProfileForImageBuilder", "AmazonSSMManagedInstanceCore"])
  role       = aws_iam_role.imagebuilder.name
  policy_arn = "arn:${data.aws_partition.this.partition}:iam::aws:policy/${each.key}"
}

resource "aws_iam_instance_profile" "imagebuilder" {
  name = "elgos-dr-imagebuilder"
  role = aws_iam_role.imagebuilder.name
}

resource "aws_imagebuilder_infrastructure_configuration" "elgos_host" {
  name                          = "elgos-dr-host"
  instance_types                = ["t3.small"]
  instance_profile_name         = aws_iam_instance_profile.imagebuilder.name
  terminate_instance_on_failure = true
  # Tanpa subnet: memakai default VPC Singapura (ada sejak akun dibuat). Gagal build tetap terlihat
  # lewat status pipeline; tidak ada email per build.
}

resource "aws_imagebuilder_distribution_configuration" "elgos_host" {
  name = "elgos-dr-host"
  distribution {
    region = "ap-southeast-1"
    ami_distribution_configuration {
      name = "elgos-dr-host-{{ imagebuilder:buildDate }}"
      ami_tags = {
        Project = "ELGOS"
        Peran   = "dr-host"
      }
    }
  }
}

resource "aws_imagebuilder_image_pipeline" "elgos_host" {
  name                             = "elgos-dr-host"
  image_recipe_arn                 = aws_imagebuilder_image_recipe.elgos_host.arn
  infrastructure_configuration_arn = aws_imagebuilder_infrastructure_configuration.elgos_host.arn
  distribution_configuration_arn   = aws_imagebuilder_distribution_configuration.elgos_host.arn
  schedule {
    schedule_expression                = var.dr_ami_schedule
    pipeline_execution_start_condition = "EXPRESSION_MATCH_ONLY"
  }
  image_tests_configuration { image_tests_enabled = false }
}

# Simpan 2 AMI terakhir; yang lebih lama dihapus beserta snapshot-nya.
data "aws_iam_policy_document" "imagebuilder_lifecycle_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["imagebuilder.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "imagebuilder_lifecycle" {
  name               = "elgos-dr-imagebuilder-siklus"
  assume_role_policy = data.aws_iam_policy_document.imagebuilder_lifecycle_assume.json
}

resource "aws_iam_role_policy_attachment" "imagebuilder_lifecycle" {
  role       = aws_iam_role.imagebuilder_lifecycle.name
  policy_arn = "arn:${data.aws_partition.this.partition}:iam::aws:policy/service-role/EC2ImageBuilderLifecycleExecutionPolicy"
}

resource "aws_imagebuilder_lifecycle_policy" "elgos_host" {
  name           = "elgos-dr-host-simpan-2"
  execution_role = aws_iam_role.imagebuilder_lifecycle.arn
  resource_type  = "AMI_IMAGE"
  policy_detail {
    action {
      type = "DELETE"
      include_resources {
        amis      = true
        snapshots = true
      }
    }
    filter {
      type  = "COUNT"
      value = 2
    }
  }
  resource_selection {
    recipe {
      name             = aws_imagebuilder_image_recipe.elgos_host.name
      semantic_version = aws_imagebuilder_image_recipe.elgos_host.version
    }
  }
}

output "ecr_repositories" { value = { for k, r in aws_ecr_repository.app : k => r.repository_url } }
output "dr_ami_pipeline" { value = aws_imagebuilder_image_pipeline.elgos_host.arn }

# ---------------------------------------------------------------- 5. Akses pemulihan
# elgos-restore (main.tf) membaca salinan Singapura; di sini ditambah baca bucket utama Jakarta
# dan menarik image dari ECR di host DR.
resource "aws_iam_user_policy" "restore_dr" {
  name = "elgos-restore-dr"
  user = aws_iam_user.restore.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:GetObjectVersion", "s3:ListBucket", "s3:ListBucketVersions"]
        Resource = [aws_s3_bucket.backup_jkt.arn, "${aws_s3_bucket.backup_jkt.arn}/*"]
      },
      { Effect = "Allow", Action = ["kms:Decrypt"], Resource = aws_kms_key.backup_jkt.arn },
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      {
        Effect   = "Allow"
        Action   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability", "ecr:DescribeImages"]
        Resource = [for r in aws_ecr_repository.app : r.arn]
      },
    ]
  })
}
