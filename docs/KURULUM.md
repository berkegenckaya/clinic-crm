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

| Ad                                                     | Açıklama                              |
| ------------------------------------------------------ | ------------------------------------- |
| `DATABASE_URL`                                         | `clinic_app` bağlantısı (RLS'e tabi)  |
| `VALKEY_URL`                                           | Valkey                                |
| `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `LOOKUP_HMAC_KEY` | 32 bayt base64                        |
| `APP_ORIGIN`                                           | E-posta linkleri                      |
| `COOKIE_SECURE`                                        | Lokal http için `false`               |
| `SWAGGER_ENABLED`                                      | Varsayılan: production dışı açık      |
| `SENTRY_DSN`                                           | Opsiyonel, `https://` ile başlamalı   |
| `OPENAI_API_KEY`, `ASSISTANT_MODEL`                    | AI asistan; `disabled` = kapalı       |
| `TRUST_PROXY_HOPS`                                     | AWS'de `2` (Cloudflare + kamal-proxy) |

### Canlı provası (staging yerine, K-042)

`pnpm prod:local` iki gerçek imajı (API + web) build eder ve kamal-proxy arkasında AWS'deki yönlendirmeyle çalıştırır: http://app.localhost:8090 ve http://admin.localhost:8090. Migration da imajın içinden koşar. S3/SES yerine lokal depo ve log kullanılır. Riskli değişiklik ya da migration öncesi bununla denenir. `pnpm prod:local down` durdurur, `pnpm prod:local logs` logları gösterir. Anahtarlar `infra/.env.prod-local`'da tutulur (git'e girmez).

## AWS + GitHub ilk kurulum (bir kez)

Ne zaman: ilk pilot klinik gerçek veri girmeye karar verince (K-042). Ön koşullar: `docs/ACIK_SORULAR.md` 1–5 ve 12; `CLOUDFLARE_API_TOKEN` ortamda (Zone → DNS Edit + SSL and Certificates Edit, yalnız bu zone).

0. **Hesap:** mevcut AWS hesabında Organizations → "Create account" ile `clinic-crm` üye hesabı (fatura tek yerde, kaynaklar ayrı). Giriş IAM Identity Center kullanıcısıyla; yeni hesabın root'una MFA. AWS Activate kredisi başvurusu. GitHub'da Environment'lar: `production` (required reviewer: siz), `production-ops` (reviewer'sız, restore drill).
1. **State bucket:** `terraform -chdir=infra/terraform/bootstrap init && terraform -chdir=infra/terraform/bootstrap apply`
2. `cp infra/terraform/backend.hcl.example infra/terraform/backend.hcl` (hesap no'yu yaz)
3. **Global:** `terraform -chdir=infra/terraform/global init -backend-config=../backend.hcl` → `apply -var github_repo=… -var alert_email=… -var mail_domain=… -var cloudflare_zone_id=…`. SNS onay e-postasını onayla. **SES sandbox'tan çıkış başvurusunu hemen yap** (AWS konsolu, ~1 gün).
4. **Deploy anahtarı:** `ssh-keygen -t ed25519 -N "" -f deploy_key` — public → tfvars, private → GitHub Environment secret `DEPLOY_SSH_KEY`.
5. **Production:** `cp envs/production/production.tfvars.example envs/production/production.tfvars`, doldur; sırlar kabuktan: `export TF_VAR_openai_api_key=… TF_VAR_sentry_dsn=…` → `terraform -chdir=infra/terraform/envs/production init -backend-config=../../backend.hcl` → `plan -var-file=production.tfvars` (RDS'te PG 18 burada kesinleşir, ACIK_SORULAR #7) → **onay** → `apply`.
6. GitHub Environment `production` değişkenleri: `terraform output github_environment` (KAMAL_HOST, AWS_DEPLOY_ROLE_ARN, LOG_GROUP, FILES_BUCKET, APP_HOST, ADMIN_HOST) + `MAIL_FROM` = `Klinik CRM <no-reply@<mail_domain>>` (K-040) + `ASSISTANT_MODEL` (K-029 kararı). İsteğe bağlı web Sentry: değişken `WEB_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_WEB_PROJECT`, secret `SENTRY_AUTH_TOKEN` (Sentry'de veri bölgesi **EU**). `production-ops`'a `github_ops_environment` çıktısı.
7. Repo değişkeni `DEPLOY_ENABLED=true` (yokken `main` push'u yalnız CI çalıştırır). İlk deploy: Actions → Deploy → `setup: true`. Sırası: kamal-proxy + Valkey → `db-bootstrap.sh` (roller, şema, eklentiler) → migration → API + web deploy → smoke test. `setup` yalnız bir kez; bootstrap tekrar çalışırsa `role already exists` ile durur. Sonraki her deploy migration'dan önce RDS snapshot alır.
8. İlk Super Admin: SSM oturumuyla host'a bağlan → `docker exec -it -e PLATFORM_ADMIN_PASSWORD=… <clinic-api container> node dist/scripts/create-platform-admin.js e@posta "Ad Soyad"`; ilk girişte 2FA.
9. Cloudflare: SSL/TLS modu **Full (strict)**, "Always Use HTTPS" açık; login uçlarına WAF rate-limit kuralı.
10. Harici uptime izleme: `https://<app>/api/v1/health` ve `https://<app>/up` (Better Stack/UptimeRobot ücretsiz). İlk restore drill'i elle tetikle.

**Staging / demo ortamı (isteğe bağlı):** aynı adımlar `envs/staging` ile (t4g.small, Postgres container, hafta içi 08–20, ≈ $8–12/ay), GitHub Environment `staging` + repo değişkeni `STAGING_ENABLED=true`. Yalnız sahte veri; iş bitince `terraform destroy`.

## Günlük

- PR → CI (lint, type, birim, entegrasyon, openapi drift, Trivy, terraform validate, shellcheck, kamal config).
- `main`'e merge → (staging açıksa staging otomatik) → production onayla (migration öncesi RDS snapshot).
- Geri alma: Actions → Deploy → `rollback_to: <SHA>` (API ve web birlikte). Migration'ı geri almak gerekirse son `clinic-crm-production-predeploy-*` snapshot'ı ya da PITR (`docs/DR.md`).
