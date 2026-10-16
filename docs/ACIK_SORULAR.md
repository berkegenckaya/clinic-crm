# Açık sorular (kullanıcıdan)

| #   | Soru                                                                                                                         | Neyi engelliyor            |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | Ürün markası ve alan adı (ör. `app.<alanadi>`, `admin.<alanadi>`)                                                            | Terraform, SES, Cloudflare |
| 2   | AWS hesabı (root MFA açık) + AWS Activate başvurusu                                                                          | İlk kurulum                |
| 3   | Cloudflare hesabı ve zone; API token (DNS edit + Origin CA)                                                                  | DNS, origin sertifikası    |
| 4   | GitHub repo adı (`owner/name`) ve Environments: `staging`, `production` (reviewer: siz), `production-ops`                    | CI/CD, OIDC rolleri        |
| 5   | Uyarı e-postası (alarmlar, bütçe, DMARC)                                                                                     | global stack               |
| 6   | Sentry hesabı istiyor muyuz? (ücretsiz katman yeterli)                                                                       | Hata izleme (opsiyonel)    |
| 7   | RDS'te PostgreSQL 18 mevcut mu? — ilk `terraform plan` gösterecek; yoksa 17'ye inip `uuidv7()` yerine uygulama tarafı üretim | production DB              |
| 8   | Super Admin web paneli tasarımı (klinik paneli K-018 ile tamam)                                                              | Admin uygulaması           |
| 9   | Randevu çakışması: şimdilik uyarı + onayla kaydet (K-019). Kesin engellemeye (EXCLUDE) geçilsin mi? Klinik bazlı ayar mı?    | Takvim kuralları (sonra)   |

- **AI sohbet modeli (K-029, 2026-10-16):** lokal/test ortamında `ASSISTANT_MODEL=gpt-5.4-nano` (mini'nin ~yarı fiyatı, kıyasta 8/9). Prod'a geçmeden gerçek kullanımla yeniden değerlendirilecek: nano yeterliyse prod'da da nano, değilse kod varsayılanı `gpt-5.4-mini`. Prod env'de bu değişken açıkça yazılmalı.
