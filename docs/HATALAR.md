# Hatalar

## Açık

_(yok)_

## Çözüldü (F0 geliştirmesi sırasında)

| Belirti                                                                    | Kök neden                                                                                                        | Çözüm                                                                                             |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Davet kabulü hep `INVITATION_INVALID`                                      | `invitations` FORCE RLS → SECURITY DEFINER `find_invitation()` sahip olarak da RLS'e takıldı, klinik bağlamı yok | Migration 0004: `NO FORCE` (K-006)                                                                |
| Şifre sıfırlamadan sonra eski oturum 30 sn çalıştı                         | Guard'daki oturum önbelleği iptalden habersizdi                                                                  | Önbellek `SessionsService`'e taşındı, her iptal temizliyor                                        |
| Platform klinik listesinde üye sayısı 0                                    | Drizzle `${clinics.id}`'yi alt sorguda niteliksiz `"id"` yazdı → `m.id`'ye çözüldü                               | `"clinics"."id"` açık yazıldı                                                                     |
| Tekrarlı TC no 409 yerine 500                                              | Postgres hatası `DrizzleQueryError.cause` içinde                                                                 | `pg-error.ts` cause zincirini açıyor                                                              |
| Platform audit kaydı RLS'e takılırdı                                       | Platform tx'inde klinik bağlamı boş, satırda clinic_id dolu                                                      | Klinik bağlamıyla `tx(actor, fn, clinicId)`                                                       |
| Askıdan çıkan deneme kliniği `active` oluyordu                             | Sabit durum                                                                                                      | `trial_ends_at > now()` ise `trial`                                                               |
| Sentry eklenince 296 tip hatası                                            | `drizzle-orm` iki kopya (OTel peer'lı/peer'sız)                                                                  | `@clinic/db`'ye aynı `@opentelemetry/api` + `pnpm dedupe`                                         |
| Hata logunda hasta adı/telefonu                                            | Drizzle hata mesajı sorgu parametrelerini içeriyor                                                               | `SafeExceptionFilter` (K-010)                                                                     |
| Trivy HIGH bulguları                                                       | Base imajdaki npm'in bağımlılıkları + Debian 12 perl                                                             | trixie-slim + npm silindi (K-017)                                                                 |
| RDS ilk kurulumunda bootstrap düşerdi (`must be able to SET ROLE`)         | RDS master superuser değil; PG16+ rol oluşturan kullanıcıyı üye yapmıyor                                         | `GRANT clinic_migrator TO CURRENT_USER` — superuser olmayan kullanıcıyla simüle edilip doğrulandı |
| İlk deploy `kamal setup` ile başlasa uygulama hazırlık kontrolünde düşerdi | DB rolleri henüz yokken uygulama başlatılıyordu                                                                  | `setup`: proxy + accessory → db-bootstrap → migrate → deploy                                      |
| CI'da asistan rapor testi 21:00 UTC sonrası düştü                          | Test "bugün"ü UTC ile, rapor klinik saatiyle (İstanbul) hesaplıyordu                                             | Testte klinik günü (`Europe/Istanbul`); yeni testlerde UTC tarih kullanılmaz                      |
