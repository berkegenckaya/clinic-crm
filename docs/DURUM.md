# Durum

_Son güncelleme: 2026-10-18_

## Nerede kaldık

**F0 (Temel + DevOps) kod tarafı tamam; AWS'ye henüz hiçbir şey kurulmadı.** Kod GitHub'da: private repo `berkegenckaya/clinic-crm` (`main`), CI yeşil. Deploy, repo değişkeni `DEPLOY_ENABLED=true` olana kadar atlanır.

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

## F1 — Anamnez, dışa aktarma, özet ekranı (K-021, K-022, K-023) — tamam, kullanıcı test etti (2026-10-15, sorun bildirmedi); arkadaşı repoya eklendi

- **Anamnez**: hasta kartında "Anamnez" sekmesi (standart form, sürüm geçmişi), kritik uyarı rozetleri hasta başlığında ve Tedaviler yan panelinde. API `/patients/:id/anamnesis` (+ `/history`), migration yok.
- **Dışa aktarma**: `/print/patients/:id?doc=plan|history|file` (A4 yazdırma → PDF); plan kartında "Yazdır", hasta başlığında "Dışa aktar". CSV: Tedaviler, Hastalar (`reports.view`), Randevular (takvim, ikon düğme). Audit uçları `POST /patients/:id/exports`, `POST /exports`. `SessionGate` panel kabuğundan ayrıldı (print layout'u da kullanır).
- **Bilgiler sekmesi özeti** (kullanıcı önerisi): `components/patient-overview.tsx` — anamnez, tedavi (bekleyen/teklif/yapılan + son yapılanlar), randevu (sıradaki, son geliş, gelmedi sayısı) kartları, "Ayrıntı/Tümü" ile sekmeye geçiş. Mobilde sekme şeridi yatay kayar.
- **Tedaviler sayfası** (kullanıcı isteği): hastaya göre gruplu tablo + arama, tür, bekleme süresi, dönem, sıralama, tümünü aç/kapat; CSV filtrelenmiş görünümü verir.
- **README.md + `pnpm local:setup`**: kullanıcının arkadaşı lokal test edecek (repo paylaşımı: GitHub collaborator).
- 56 entegrasyon testi; headless tarayıcıda doğrulandı (anamnez akışı, 3 PDF belgesi + gerçek A4 PDF render, CSV indirmeleri, özet kartları, gruplu Tedaviler filtreleri, 390px mobil).

## F2 — Finans (K-024) — tamam, kullanıcı testi bekliyor

- Migration `0008_finance`: `payments` (silme/değiştirme trigger'la engelli, iptal edilir), `installment_plans` + `installments`, `expenses`; `treatment_plan_items.discount`.
- API modülü `finance`: `/patients/:id/account`, `/patients/:id/payments`, `/payments/:id/cancel`, `/payments`, `/finance/summary|debtors|earnings`, `/finance/commissions/:membershipId`, `/patients/:id/installment-plans`, `/installment-plans/:id`, `/expenses`. Klinik tarafı: `/treatment-plans/:id/discount`, kalemde `discount`. Hasta belgesi audit'i tür bazında izin kontrolü (`PATIENT_EXPORT_PERMISSION`).
- Web: hasta kartında **Finans** sekmesi (özet, hareketler + yürüyen bakiye, tahsilat/iade, iptal, taksit, makbuz/ekstre), başlıkta bakiye rozeti, Bilgiler'de "Hesap" kartı; `/finance` sekmeleri Özet · Tahsilatlar · Borçlular · Kasa · Giderler · Hakediş; plan kartında indirim (kalem popover'ı + "İndirim uygula"); yazdırma `/print/patients/:id/finance?doc=receipt|statement`.
- Kullanıcı isteği (2026-10-15): uzun listeler sayfalanır — `ListPager` (işlem geçmişi 15, diğerleri 20–25).
- 62 entegrasyon + 23 birim testi; headless tarayıcıda uçtan uca doğrulandı.

## Bildirimler + taksit takibi (K-025) — tamam, kullanıcı testi bekliyor

- Migration `0009_notifications` (`notification_states`). API `GET /notifications`, `POST /notifications/mark` (read/unread/snooze), `GET /finance/installments`.
- Web: başlıkta zil (okunmamış sayısı, son 8), `/notifications` (Yeni / Ertelenen / Okunan, tür filtresi, sayfalı), gösterge panelinde "Hatırlatmalar", Finans → Taksitler (gecikenler / bugün / 7 gün / 30 gün / tümü, satırdan tahsilat).
- 65 entegrasyon testi; headless tarayıcıda doğrulandı (masaüstü + 390px).

## AI asistan (K-026) — tamam, kullanıcı testi bekliyor

- API `assistant` modülü (`/assistant/chat` SSE, `/assistant/status`), 8 salt okuma aracı, rol bazlı araç listesi, modele yalnız özet (`toModelOutput`), `store: false`. Ayar `settings.aiAssistant` (migration yok, jsonb). Env: `OPENAI_API_KEY`, `ASSISTANT_MODEL`.
- Web: `components/assistant/*` (widget, sohbet, kartlar), `/assistant` sayfası, kenar çubuğunda "AI asistan", Klinik ayarları → Genel'de aç/kapa.
- 69 entegrasyon testi (4 yeni: kapalı/açık, PII'nin modele gitmemesi, rol bazlı araçlar, bozuk geçmiş) + birim testleri; headless tarayıcıda doğrulandı (sahte anahtarla: ayar, widget, hata gösterimi, tam ekran sayfa aynı sohbet, 390px). Gerçek model cevapları kullanıcının `OPENAI_API_KEY`'iyle test edilecek.
- KVKK: OpenAI alt işleyen olarak sözleşme/aydınlatmaya eklenmeli (`docs/KVKK.md`).
- Devamı (aynı gün): sayfa bağlamı, kart satır işlemleri (ara/WhatsApp/tahsilat/randevu, geldi/gelmedi), onaylı randevu + tahsilat (imzalı onay), boş saat arama, sonraki soru önerileri. 71 entegrasyon testi; gerçek modelle uçtan uca doğrulandı. Push edildi (f5e9635).

## Raporlar, Stok, İletişim (K-030, K-031, K-032) — tamam, kullanıcı testi bekliyor

Kenar çubuğunda "Yakında" menü kalmadı.

- **Raporlar** (`/reports`): Genel · Hekimler · Tedaviler · Randevular · Hastalar, ortak dönem, Excel. Hekim yalnız kendi satırını görür (`/reports/me`). AI `clinicReport` aracı (yalnız toplamlar).
- **Stok** (`/inventory`, migration `0010_inventory`): Malzemeler · Hareketler · Tedavi malzemeleri. Stok = hareket defteri; alım isteğe bağlı gider açar; tedavi "yapıldı" olunca bağlı malzemeler ilk şubeden düşer, geri alınınca iade. Kritik stok Bildirimler'de. AI `listStock` + onaylı `stock.move`.
- **İletişim** (`/messages`, migration `0011_messaging`): Hatırlatmalar (yarınki randevu, borç, taksit, gelmeyen, kontrol, doğum günü) · Gönderilenler · Şablonlar. Gönderim şimdilik manuel (WhatsApp/SMS uygulamasında hazır metin açılır); sağlayıcı F3.
- 87 entegrasyon + 29 birim testi, lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda yeni hesapla tüm sekmeler (konsol/istek hatası yok), malzeme ekleme diyaloğu, 390px mobil (yatay taşma yok).
- Lokal DB'ye 0010–0011 uygulandı. Not: lokal API `node --watch` olmadan çalışıyorsa yeni build sonrası elle yeniden başlatılmalı (eski süreç `/messages`'a 404 veriyordu).

Bekleyen F1 işleri:

1. Dosya/röntgen (S3 presigned; lokal için MinIO veya disk).
2. Bulgu düzenleme, köprü aralığı (BACKLOG).
3. Randevu: süre değiştirme (alt kenardan sürükleme), hatırlatma (F3 SMS), realtime (SSE), hekim `own` kapsamı, klinik saat dilimine göre ızgara.
4. Rakipten içe aktarma (hasta + randevu, CSV/Excel).

## F0'da bilerek ertelenenler

- Next.js panel/admin kabuğu → **kullanıcı UI'ı önce konuşmak istedi.**
- OpenTelemetry → Grafana: Sentry tracing (OTel tabanlı) şimdilik yeterli; BACKLOG.
- İlk gerçek deploy: AWS hesabı, alan adı, Cloudflare, GitHub repo kullanıcıdan bekleniyor (`docs/ACIK_SORULAR.md`, `docs/KURULUM.md` adım adım).

## AI ile günlük işlemler (K-027) — tamam, kullanıcı testi bekliyor (push edildi, b215723)

- Tek onaylı yazma aracı `runActions`: tek mesajda birden çok işlem → tek kart, "Hepsini onayla". 19 eylem (hasta, randevu ver/taşı/durum, bulgu, plan, tedavi + yapıldı, indirim, anamnez, tahsilat/iade/iptal, taksit, gider, bildirim). `@s1` ile önceki adımın kaydı. Yeni okuma araçları + `openPage`.
- 74 entegrasyon testi (yeni: onay/ret/imza, çok adım + referans, ilk hatada durma, sürümün onaydan sonra okunması, rol filtresi). Gerçek modelle 4 senaryo uçtan uca doğrulandı; headless tarayıcıda kart (masaüstü + 390px).
- **K-028 (aynı gün):** ⌘K / Ctrl+K her sayfada asistanı açar; gösterge panelinde "Günün brifingi" (bugünkü hastalar + anamnez uyarısı, borç/geciken taksit, bekleyen tedavi; satırdan "Tahsilat"/"Randevu" asistanı taslakla açar); hasta kartında "AI özet" (istek üzerine, ad/anamnez modele gitmez). 76 entegrasyon testi; gerçek modelle ve headless tarayıcıda (masaüstü + 390px) doğrulandı.
- **K-029 (aynı gün):** AI maliyeti — sayfa bağlamı mesaj metadata'sına (önbellek turlar arası tutar), `promptCacheKey`, kısa çıktı, 16 mesaj penceresi, ince şema, özet için `gpt-5.4-nano`, klinik başına aylık token sınırı (Valkey) + ayarlarda kullanım çubuğu. 7 model gerçek senaryolarla karşılaştırıldı. Kod varsayılanı gpt-5.4-mini; kullanıcı kararıyla lokal/test `.env`'de sohbet `gpt-5.4-nano` — prod öncesi yeniden değerlendirilecek (`docs/ACIK_SORULAR.md`).

## Sıradaki adım

1. Kullanıcı Finans, Bildirimler, AI (K-027..K-029) ve Raporlar/Stok/İletişim'i test etsin. Sıradaki AI işi: sesli komut + muayene diktesi; İletişim'de AI ile boşluk doldurma / tahsilat hatırlatma metni.
2. F1 kalanları: dosya/röntgen, randevu eklentileri, içe aktarma.
3. En son: AWS hesapları hazır olunca `docs/KURULUM.md` → bootstrap → global → staging apply → `DEPLOY_ENABLED=true` → ilk deploy (`setup: true`).
