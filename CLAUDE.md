# Clinic CRM – Proje Rehberi

Diş klinikleri için web tabanlı CRM/ERP (SaaS). Hedef: önce Dentsy kapsamına eşitlik (F0–F6), sonra Büyüme CRM'i, AI asistan, sağlık turizmi. Kullanıcı tek geliştirici + Claude.

Bu dosya her oturumda okunur; kısa tutulur. Ayrıntı `docs/` altındadır.

## Önce bunları oku

| Dosya                                    | Ne için                                                    |
| ---------------------------------------- | ---------------------------------------------------------- |
| `docs/DURUM.md`                          | **Şu an nerede kaldık** — her oturuma buradan başla        |
| `docs/KARARLAR.md`                       | Teknik/ürün kararları (K-xxx), kodda bu numaralarla anılır |
| `docs/BACKLOG.md`                        | Fazlar ve yapılacaklar                                     |
| `docs/HATALAR.md`                        | Bilinen hatalar ve çözülenlerin kök nedeni                 |
| `docs/KVKK.md`                           | Kişisel veri envanteri ve teknik önlemler                  |
| `docs/KURULUM.md`                        | Lokal kurulum, AWS/GitHub ilk kurulum, komutlar            |
| `docs/DR.md`                             | Yedek, geri yükleme, felaket senaryoları                   |
| `docs/ACIK_SORULAR.md` / `docs/HUKUK.md` | Kullanıcıdan / avukattan cevap bekleyenler                 |

## Değişmez kurallar

- **Hasta verisi özel nitelikli kişisel veridir (KVKK).** Hiçbir log, hata mesajı, Sentry olayı veya audit `meta` alanı ad, telefon, TC no, not, anamnez içermez. Yeni kişisel veri alanı/servis eklemeden önce `docs/KVKK.md` güncellenir.
- **Tenant izolasyonu iki katlı (K-006):** her sorgu `DbService.tx(actor, …)` içinde çalışır (RLS bağlamı); doğrudan `pool.query` ile veri okunmaz. Her yeni tenant tablosunda `clinic_id NOT NULL`, RLS `ENABLE + FORCE` ve politika olur — `apps/api/test/isolation.int.test.ts` bunu otomatik denetler.
- **Route'lar varsayılan kapalı:** her controller ucu `@Public`, `@RequirePermission(...)`, `@ClinicOptional` veya `@PlatformApi` taşır; yoksa guard reddeder.
- **Platform (Super Admin) hasta verisi göremez**, yalnız klinik sahibinin verdiği süreli destek erişimiyle (K-007).
- **Migration düzenlenmez**, yenisi yazılır. Production'a giden migration geriye uyumludur (expand/contract): eski sürüm yeni şemayla çalışmaya devam edebilmeli.
- **Para** `bigint` kuruş + `currency`; **zaman** `timestamptz`; **PK** UUIDv7.
- **API sözleşmesi** `@clinic/contracts` zod şemalarıdır; controller'da `@ZodBody/@ZodQuery` kullanılır (doğrulama + OpenAPI tek kaynaktan).
- **Arayüz metinleri Türkçe**, kod/değişken/commit İngilizce. Hata yanıtları `{ code }` döner, metne çevirme web'in işidir.
- **UI işine başlamadan önce kullanıcıyla tasarım konuşulur.**
- Commit yalnızca kullanıcı isteyince.

## Yapı

```
apps/site           Next.js statik tanıtım sitesi (K-048); içinde apps/web'in vitrin build'i (K-047)
apps/api            NestJS 12 (Fastify, ESM, SWC) — REST /api/v1, Swagger /api/docs
packages/db         Drizzle şema + drizzle/ migration'lar (+ bootstrap/bootstrap.sql roller)
packages/contracts  zod şemaları, izin matrisi, openapi.json (üretilir)
infra/              docker-compose (lokal), kamal/, terraform/, scripts/
.github/workflows   ci.yml, deploy.yml, restore-drill.yml
```

Modüller (`apps/api/src`): identity · tenancy · patients · platform · audit · health. Modüller birbirinin tablosuna yazmaz; servis üzerinden konuşur.

## Komutlar

```
pnpm db:up                      # lokal Postgres 18 + Valkey (docker)
pnpm db:migrate                 # DATABASE_MIGRATOR_URL ile
pnpm build && pnpm --filter @clinic/api dev
pnpm lint && pnpm typecheck && pnpm test     # birim
pnpm test:int                   # entegrasyon (Testcontainers, Docker gerekir)
pnpm format                     # prettier
pnpm --filter @clinic/api openapi            # packages/contracts/openapi.json
pnpm --filter @clinic/db generate            # şemadan migration üret
```

Bir iş bitti sayılmadan önce `lint`, `typecheck`, `test`, `test:int` temiz geçer ve openapi.json günceldir (CI kontrol eder).

## Proje hafızasını güncel tut

| Ne oldu                            | Nereye                               |
| ---------------------------------- | ------------------------------------ |
| İş başladı/bitti, yeni iş          | `docs/BACKLOG.md`                    |
| Hata bulundu / çözüldü (kök neden) | `docs/HATALAR.md`                    |
| Teknik/ürün kararı                 | `docs/KARARLAR.md` (yeni K-numarası) |
| Kullanıcıya sorulacak              | `docs/ACIK_SORULAR.md`               |
| Oturum sonu                        | `docs/DURUM.md`                      |
