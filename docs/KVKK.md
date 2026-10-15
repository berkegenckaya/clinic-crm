# KVKK – Veri envanteri ve teknik önlemler

Rol dağılımı: **klinik = veri sorumlusu**, **biz = veri işleyen** (veri işleme sözleşmesi şablonu: `docs/HUKUK.md`). Sağlık verisi özel nitelikli kişisel veridir.

## Envanter

| Veri                                                                         | Nerede                                                                               | Koruma                                                                                                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Hasta adı, soyadı, telefon, e-posta, doğum tarihi, cinsiyet, adres, notlar   | `app.patients`                                                                       | RLS (klinik + destek grant'i), TLS, RDS KMS şifreleme                                                           |
| TC kimlik no                                                                 | `patients.national_id_enc` / `_hash`                                                 | AES-256-GCM + HMAC; API döndürmez                                                                               |
| Randevu: hasta, hekim, zaman, işlem başlığı, not (sağlık bilgisi içerebilir) | `app.appointments`                                                                   | RLS (hasta verisiyle aynı politika), audit                                                                      |
| Diş bulguları, tedavi planları ve yapılan tedaviler (sağlık verisi)          | `app.tooth_findings`, `treatment_plans`, `treatment_plan_items`                      | RLS (hasta verisi politikası), audit (meta'da bulgu/tedavi adı yok)                                             |
| Anamnez (sağlık geçmişi)                                                     | `app.patient_anamnesis`                                                              | RLS, append-only, görüntüleme/kayıt audit'i (içeriksiz), okuma `clinical.read`                                  |
| Hasta ödemeleri, iadeler, taksit planı, indirim (mali veri, tedaviye bağlı)  | `app.payments`, `installment_plans`, `installments`, `treatment_plan_items.discount` | RLS (hasta verisi politikası), ödeme silinmez (trigger), audit (meta'da tutar/not yok), görme `finance.collect` |
| Bildirim okundu/ertele işaretleri                                            | `app.notification_states`                                                            | Yalnız üye id + bildirim anahtarı (id'ler), kişisel veri yok; tenant RLS                                        |
| Röntgen/foto/belge                                                           | S3 `clinic-crm-<env>-files-*`                                                        | Private, KMS, presigned URL, versioning                                                                         |
| KVKK / pazarlama rızası zamanı                                               | `patients.kvkk_consent_at`, `marketing_consent_at`                                   | İYS kontrolü F3                                                                                                 |
| Personel: ad, e-posta, şifre hash'i, TOTP sırrı                              | `app.users`                                                                          | argon2id, TOTP AES-GCM                                                                                          |
| Oturum: IP, user agent                                                       | `app.sessions`, `platform_sessions`                                                  | 30 gün / 12 saat ömür                                                                                           |
| İşlem izi: kim, ne, hangi hasta id'si, IP                                    | `app.audit_log`                                                                      | Append-only; içerik yok, yalnız id                                                                              |
| Uygulama logları                                                             | CloudWatch `/clinic-crm/<env>/api`                                                   | Kişisel veri yazılmaz (K-010), 90 gün                                                                           |
| Hata izleme                                                                  | Sentry (varsa)                                                                       | `dataCollection` kapalı + `scrubEvent`                                                                          |

## Kurallar

- Yeni alan/tablo/servis kişisel veri içeriyorsa önce bu tablo güncellenir.
- Log, hata, audit `meta`, Sentry'ye kişisel veri yazılmaz; testler (`sentry-scrub.test.ts`) bunu korur.
- Hasta kaydı görüntüleme dahil her erişim audit'e yazılır; klinik kendi audit'ini görür.
- Platform ekibi hasta verisine yalnız klinik izniyle, süreli erişir (K-007).
- Silme: hasta soft-delete; yasal saklama süresi sonrası imha işi — süre avukattan bekleniyor (`docs/HUKUK.md`).
- Veri konumu: AWS eu-central-1, yedek replikası eu-west-1 (AB). Yurt dışı aktarım: standart sözleşme + aydınlatma.

## Dışa aktarma (K-022)

PDF (yazdırma sayfası) ve CSV dosyaları kullanıcının cihazında oluşur; sistem dışına çıkan her belge/liste audit'e yazılır (`patient.export`, `list.export`; meta yalnız tür, plan id, adet). Yazdırılan belgelerde "kişisel sağlık verisi içerir" uyarısı bulunur. Tüm hasta listesinin dışa aktarımı yalnız `reports.view` (sahip, yönetici, muhasebe).
