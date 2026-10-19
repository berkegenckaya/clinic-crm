# Kurulum

## Lokal geliştirme

Gerekenler: Node 24, pnpm 12, Docker.

```
pnpm install
pnpm db:up                                    # Postgres 18 :54320, Valkey :63790
pnpm build
DATABASE_MIGRATOR_URL=postgres://clinic_migrator:migrator@localhost:54320/clinic pnpm db:migrate
cp apps/api/.env.example apps/api/.env        # anahtarlar: openssl rand -base64 32
pnpm --filter @clinic/api dev                 # http://localhost:4000/api/docs
```

İlk Super Admin: `PLATFORM_ADMIN_PASSWORD=… pnpm --filter @clinic/api platform-admin:create e@posta "Ad Soyad"` (lokalde `apps/api/.env` okunur). Giriş: `/admin/login`; ilk girişte 2FA kurulumu istenir.

### Ortam değişkenleri (API)

| Ad                                                     | Açıklama                             |
| ------------------------------------------------------ | ------------------------------------ |
| `DATABASE_URL`                                         | `clinic_app` bağlantısı (RLS'e tabi) |
| `VALKEY_URL`                                           | Valkey                               |
| `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `LOOKUP_HMAC_KEY` | 32 bayt base64                       |
| `APP_ORIGIN`                                           | E-posta linkleri                     |
| `COOKIE_SECURE`                                        | Lokal http için `false`              |
| `SWAGGER_ENABLED`                                      | Varsayılan: production dışı açık     |
| `SENTRY_DSN`                                           | Opsiyonel, `https://` ile başlamalı  |

## AWS + GitHub ilk kurulum (bir kez)

Ön koşullar: `docs/ACIK_SORULAR.md` 1–5. `CLOUDFLARE_API_TOKEN` ortamda.

1. **State bucket:** `terraform -chdir=infra/terraform/bootstrap init && terraform -chdir=infra/terraform/bootstrap apply`
2. `cp infra/terraform/backend.hcl.example infra/terraform/backend.hcl` (hesap no'yu yaz)
3. **Global:** `terraform -chdir=infra/terraform/global init -backend-config=../backend.hcl` → `apply -var github_repo=… -var alert_email=… -var mail_domain=… -var cloudflare_zone_id=…`. SNS onay e-postasını onayla. SES sandbox'tan çıkış başvurusu (AWS konsolu).
4. **Deploy anahtarı:** `ssh-keygen -t ed25519 -N "" -f deploy_key` — public → tfvars, private → GitHub Environment secret `DEPLOY_SSH_KEY` (staging ve production).
5. **Staging:** `cp envs/staging/staging.tfvars.example envs/staging/staging.tfvars`, doldur → `terraform -chdir=infra/terraform/envs/staging init -backend-config=../../backend.hcl` → `plan -var-file=staging.tfvars` → **onay** → `apply`.
6. GitHub Environment `staging` değişkenleri: `terraform output github_environment` (KAMAL_HOST, AWS_DEPLOY_ROLE_ARN, LOG_GROUP, APP_HOST, ADMIN_HOST, FILES_BUCKET = `files_bucket` çıktısı, MAIL_FROM = `Klinik CRM <no-reply@<mail_domain>>` — SES kimliğindeki alan adıyla, K-040).
7. Repo değişkeni `DEPLOY_ENABLED=true` (Settings → Secrets and variables → Actions → Variables; yokken `main` push'u yalnız CI çalıştırır). İlk deploy: Actions → Deploy → `setup: true`. Sırası: kamal-proxy + accessory'ler (Valkey, staging'de Postgres) → `db-bootstrap.sh` (roller, şema, eklentiler) → migration → deploy → smoke test. `setup` yalnız bir kez; bootstrap tekrar çalışırsa `role already exists` ile durur.
8. **Production:** 5–7'nin aynısı `envs/production` ile; Environment `production`'a **required reviewer** ekle. `production-ops` Environment'ına `github_ops_environment` çıktısını yaz (restore drill).
9. Cloudflare: SSL/TLS modu **Full (strict)**, "Always Use HTTPS" açık.
10. Harici uptime izleme: `https://<app>/api/v1/health` (Better Stack/UptimeRobot ücretsiz).

## Günlük

- PR → CI (lint, type, birim, entegrasyon, openapi drift, Trivy, terraform validate, shellcheck, kamal config).
- `main`'e merge → staging otomatik → production onayla.
- Geri alma: Actions → Deploy → `rollback_to: <SHA>`.
