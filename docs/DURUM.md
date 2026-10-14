# Durum

_Son güncelleme: 2026-10-14_

## Nerede kaldık

**F0 (Temel + DevOps) kod tarafı tamam; AWS'ye henüz hiçbir şey kurulmadı.** Hiçbir şey commit edilmedi (kullanıcı istemedi).

Hazır olanlar:

- Monorepo (pnpm 12 + Turborepo), lokal docker-compose (Postgres 18, Valkey 8).
- DB: 5 migration — fonksiyonlar, çekirdek tablolar, RLS + audit, oturum durumu, invitations NO FORCE. Bootstrap, RDS benzeri superuser olmayan kullanıcıyla doğrulandı.
- API: auth (kayıt, giriş, TOTP, refresh rotasyonu, kilit, şifre sıfırlama, e-posta doğrulama, klinik değiştirme), tenancy (klinik, şube, ünit, üyeler, davet, destek erişimi, audit), hastalar (CRUD, Türkçe arama, şifreli TC, optimistic lock, görüntüleme audit'i), platform (ayrı giriş + 2FA, klinik listesi, askıya alma, izinli destek erişimi), health/ready, Swagger, Sentry (PII kapalı).
- Testler: 38 entegrasyon (Testcontainers: auth, izolasyon, roller, platform, OpenAPI) + 10 birim (api) + 6 (contracts). lint/typecheck/format temiz.
- Docker imajı (arm64 build CI'da), Trivy temiz.
- Kamal config (staging/production, `kamal config` ile doğrulandı), script'ler (migrate, db-bootstrap, restore-drill; shellcheck temiz).
- Terraform: bootstrap, global, staging, production (`terraform validate` temiz; `plan/apply` yapılmadı).
- GitHub Actions: ci, deploy (staging otomatik → production onaylı, rollback), haftalık restore drill (actionlint temiz).

## UI (apps/web) — klinik paneli tamam (K-018)

- Kabuk: `lib/nav.ts`, `components/panel/*` (sidebar, klinik seçici, kullanıcı menüsü, header, panel kapısı).
- Sayfalar `app/(panel)/`: dashboard, patients (+ `[id]`), team, branches, settings, security. Ortak: `components/patient-form.tsx`, `components/audit-list.tsx`.
- API: hasta güncellemesinde isteğe bağlı alanlar `null` ile boşaltılabilir (+ test).
- web lint/typecheck, api typecheck, `test:int` temiz; openapi.json güncel.
- Lokal demo hesabı: `demo@klinik.test` / `DemoKlinik2026!` (klinik sahibi, ilk girişte 2FA kurulumu).
- Kullanıcı panele baktı, beğendi. Super Admin web paneli henüz yok.

## F1 — Randevu takvimi (K-019) — tamam

- DB: migration `0005_appointments` (RLS = hasta verisi politikası, birleşik FK'ler; `units` için `(clinic_id, branch_id, id)` unique).
- API `/appointments` (liste/getir/oluştur/güncelle/sil), çakışmada `409 APPOINTMENT_OVERLAP` + `force`. 5 yeni entegrasyon testi (toplam 45).
- Web: `/appointments` gün (ünit sütunları) + hafta görünümü, hekim/şube filtresi, boş slota tıkla → yeni randevu, sürükle-bırak taşıma, şimdi çizgisi, detay paneli (durum, düzenle, sil), hasta seçici (yerinde yeni hasta), çakışma onayı. Hasta kartında "Randevular" sekmesi, gösterge panelinde "Bugünkü randevular", klinik ayarlarında takvim aralığı.
- Headless tarayıcıda doğrulandı (gün/hafta, sürükle-bırak, diyalog, koyu tema, 390px mobil); kullanıcı da test etti.
- Lokal test hesabı: `takvim@klinik.test` / `TakvimTest2026!` (2FA sırrı yalnız oturum scratchpad'inde; kullanıcı için `demo@klinik.test` kullanılır).

## F1 — Odontogram + tedavi planı (K-020) — tamam

- DB: migration `0006_clinical` (`treatment_catalog` tenant RLS; `tooth_findings`, `treatment_plans`, `treatment_plan_items` PHI RLS).
- Contracts: `clinical.ts` (FDI yardımcıları, şemalar, `DEFAULT_TREATMENT_CATALOG` — 47 Türkçe tedavi, fiyatsız) + birim testi.
- API modülü `clinical`: `/treatment-catalog` (liste, ekle, güncelle, sil, `load-defaults`), `/patients/:id/findings`, `/findings/:id`, `/patients/:id/treatment-plans`, `/treatment-plans/:id(/items)`, `/treatment-plan-items/:id`. Kayıtta katalog kopyalanır. 6 yeni entegrasyon testi (toplam 51).
- Web: hasta kartında **Tedavi** sekmesi (`components/treatment/*`, `components/odontogram.tsx`): anatomik dişler, yüzey seçimi (5 parçalı daire), katman anahtarı, süt dişleri, bulgu ekle/sil, tedavi ekle diyaloğu (katalog arama, yüzey, çene, fiyat), plan kartları (onayla/reddet/taslağa al/yeniden adlandır/sil, kalem yapıldı/iptal/geri al, fiyat düzenleme, toplamlar). Ayarlarda **Tedavi kataloğu** sekmesi (`/settings?tab=catalog`).
- Headless tarayıcıda doğrulandı (seçim → tedavi/bulgu ekleme, yapıldı işaretleme, katalog fiyatı kaydı, süt dişleri, koyu tema, 390px mobil). Bulunan sorun (diyalog alçak ekranda kaydırılamıyordu) düzeltildi.
- Lokal DB'ye migration uygulandı; mevcut demo kliniğinin kataloğu boş → Ayarlar → Tedavi kataloğu → "Varsayılan listeyi yükle".
- **Tedaviler sayfası** (`/treatments`, kenar çubuğunda açıldı): bekleyen (onaylı plan), teklif (taslak plan), ayın yapılanları; hekim filtresi, toplamlar, hastaya bağlantı (`?tab=treatment`). API `GET /treatment-plan-items` (+ test, toplam 52).
- Kullanım turu (K-020 devamı, migration `0007_treatment_effects`): "Bugün yapıldı", tedavi yapılınca şemanın otomatik güncellenmesi, hızlı ekle düğmeleri, tedavi geçmişi, Tedaviler sayfasında satırdan işlem + yan panel, plan hekimi düzenleme, fiyatsız tedavi ekleyebilme. 8 klinik entegrasyon testi (toplam 53).
- Kullanıcı test etti (2026-10-14).

## F1 — Anamnez, dışa aktarma, özet ekranı (K-021, K-022, K-023) — tamam, kullanıcı henüz test etmedi

- **Anamnez**: hasta kartında "Anamnez" sekmesi (standart form, sürüm geçmişi), kritik uyarı rozetleri hasta başlığında ve Tedaviler yan panelinde. API `/patients/:id/anamnesis` (+ `/history`), migration yok.
- **Dışa aktarma**: `/print/patients/:id?doc=plan|history|file` (A4 yazdırma → PDF); plan kartında "Yazdır", hasta başlığında "Dışa aktar". CSV: Tedaviler, Hastalar (`reports.view`), Randevular (takvim, ikon düğme). Audit uçları `POST /patients/:id/exports`, `POST /exports`. `SessionGate` panel kabuğundan ayrıldı (print layout'u da kullanır).
- **Bilgiler sekmesi özeti** (kullanıcı önerisi): `components/patient-overview.tsx` — anamnez, tedavi (bekleyen/teklif/yapılan + son yapılanlar), randevu (sıradaki, son geliş, gelmedi sayısı) kartları, "Ayrıntı/Tümü" ile sekmeye geçiş. Mobilde sekme şeridi yatay kayar.
- **Tedaviler sayfası** (kullanıcı isteği): hastaya göre gruplu tablo + arama, tür, bekleme süresi, dönem, sıralama, tümünü aç/kapat; CSV filtrelenmiş görünümü verir.
- **README.md + `pnpm local:setup`**: kullanıcının arkadaşı lokal test edecek (kod henüz commit/push edilmedi — paylaşım yolu kullanıcıda).
- 56 entegrasyon testi; headless tarayıcıda doğrulandı (anamnez akışı, 3 PDF belgesi + gerçek A4 PDF render, CSV indirmeleri, özet kartları, gruplu Tedaviler filtreleri, 390px mobil).

## Sırada (F1 devam)

1. Kullanıcı (ve arkadaşı) anamnez, dışa aktarma, Bilgiler özeti ve yeni Tedaviler ekranını test eder; geri bildirime göre düzeltme. Açık küçük işler BACKLOG'da (bulgu düzenleme, köprü aralığı).
2. Dosya/röntgen (S3 presigned; lokal için MinIO veya disk) — kullanıcının seçtiği sıra: Anamnez → Export → **Dosyalar**.
3. Randevu: süre değiştirme (alt kenardan sürükleme), hatırlatma (F3 SMS), realtime (SSE), hekim `own` kapsamı, klinik saat dilimine göre ızgara.
4. Rakipten içe aktarma (hasta + randevu, CSV/Excel).

## F0'da bilerek ertelenenler

- Next.js panel/admin kabuğu → **kullanıcı UI'ı önce konuşmak istedi.**
- OpenTelemetry → Grafana: Sentry tracing (OTel tabanlı) şimdilik yeterli; BACKLOG.
- İlk gerçek deploy: AWS hesabı, alan adı, Cloudflare, GitHub repo kullanıcıdan bekleniyor (`docs/ACIK_SORULAR.md`, `docs/KURULUM.md` adım adım).

## Sıradaki adım

1. F1 devamı (yukarıdaki "Sırada").
2. Kullanıcı hesapları hazırlayınca: `docs/KURULUM.md` → bootstrap → global → staging apply → ilk deploy (`setup: true`).
3. F1: randevu takvimi, odontogram, tedavi planı, dosyalar, içe aktarma.
