# Durum

_Son güncelleme: 2026-10-20_

## Nerede kaldık

**2026-10-20 — herkese açık demo sunucusu çalışıyor (K-043).** Oracle Always Free ARM VM (4 OCPU / 24 GB, Ubuntu 24.04), `infra/scripts/demo-server.sh`, Cloudflare hızlı tüneli (`*.trycloudflare.com`, adres yeniden başlatmada değişir; `demo-server.sh url`). `DEMO_MODE`: klinik kullanıcısına 2FA yok. Giriş `demo@klinik.test` / `DemoKlinik2026!`, 260 hastalık sahte veri. Sabit adres için alan adı şimdilik alınmayacak (kullanıcı kararı); alınınca KURULUM → "Demo sunucusu".

Açık: (1) asistan — kullanıcı ayrı OpenAI projesi (5 $ bütçe) anahtarını sunucuda `infra/.env.demo`'ya ekleyecek, sonra `git pull && demo-server.sh up --no-build` (model gpt-5.4-nano, aylık 3M token). (2) Kasa ve stok malzeme listesi zaten sayfalı; kullanıcı "hariç" seçmişti, sayfalamayı kaldırma kararı bekliyor. (3) Sonraki büyük iş: F3 kuyruk/worker; AWS ilk pilot klinikle.

**Sentry demoda çalışıyor (2026-10-20, iki proje `clinic-api` + `clinic-web`, EU; tarayıcı olayı doğrulandı: URL `:id`'li ve query'siz, hata mesajı ve kullanıcı yok):** `infra/.env.demo` → `SENTRY_DSN` + `WEB_SENTRY_DSN` (EU, iki proje), ortam etiketi `demo`, test: `demo-server.sh sentry-test` (KURULUM → Demo sunucusu). API'de `traceLifecycle: "static"`: Sentry v11 span'leri varsayılan olarak akıtıyor ve `beforeSendTransaction` (scrubEvent) atlanıyordu.

Son commit'ler: `fb4823c` (K-042 + 2FA yönlendirme düzeltmesi + numaralı sayfalama + `demo-data.sql`), `2c3249e`, `03b9a7d` (K-043), `1e1d0e3` (demo AI).

**F0 (Temel + DevOps) kod tarafı tamam; AWS'ye henüz hiçbir şey kurulmadı — bilinçli olarak, ilk pilot klinik gelene kadar (K-042).** Kod GitHub'da: private repo `berkegenckaya/clinic-crm` (`main`), CI yeşil. Deploy, repo değişkeni `DEPLOY_ENABLED=true` olana kadar atlanır.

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
- Kullanıcı panele baktı, beğendi. Super Admin paneli K-033 ile eklendi (`/admin`).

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

## F1 — Dosya/röntgen (K-035) + rakipten içe aktarma (K-036) — tamam, kullanıcı testi bekliyor, commit edilmedi

- Migration `0013_patient_files` (mevcut boş `patient_files` genişletildi) ve `0014_patient_import` (`patients.external_ref`); lokal DB'ye uygulandı.
- **Dosyalar:** hasta kartında "Dosyalar" sekmesi — sürükle-bırak çoklu yükleme, tür tahmini, diş no, çekim tarihi, önizleme küçük resmi, görüntüleyici (yakınlaştır/kaydır/döndür/parlaklık/kontrast/negatif). API `/patients/:id/files`, `/patient-files/:id(/complete|/url)`; S3 (AWS) ya da `apps/api/.storage` (lokal). Kamal için GitHub Environment değişkeni `FILES_BUCKET` gerekecek.
- **İçe aktarma:** Klinik ayarları → "İçe aktarma": Excel/CSV, sütun eşleştirme, hekim/ünit eşleştirme, "Kontrol et" (sunucuda dry run), satır bazında hata listesi + CSV, tekrar yüklemede çoğaltmaz. API `/imports/patients`, `/imports/appointments`.
- 107 entegrasyon testi (yeni: `files.int.test.ts`, `imports.int.test.ts`), lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda: PNG + PDF yükleme, görüntüleyici, 30 MB yükleme; gerçek .xlsx (Excel tarihleri) ve Windows-1254 CSV ile hasta + randevu aktarımı.

## Super Admin operasyonları (K-034) — tamam, kullanıcı testi bekliyor, commit edilmedi

- Migration `0012_platform_ops` (lokal DB'ye uygulandı). Klinik detayı sekmeli: Genel (hesap, başlangıç adımları, AI kotası, modüller) · Ekip (satır işlemleri) · Notlar · Kayıt izi. Başlıkta etiketler. Yeni sayfalar: Duyurular, Sistem. Genel bakış'a başlangıç hunisi ve takılan klinikler eklendi. Klinik listesinde etiket filtresi var.
- Klinik paneli: duyuru bandı (kapatılabilir), kapalı modüller menüde görünmez ve API `FEATURE_DISABLED` döner, platform asistanı kapattıysa ayarlarda bilgi notu çıkar.
- 101 entegrasyon testi (11 yeni: `platform-ops.int.test.ts`), lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda: admin girişi + 2FA, genel bakış, sistem, klinik detayında etiket/modül/kota/şifre sıfırlama/not, duyuru oluşturma (seçili klinik), etiket filtresi, yeni klinikle duyuru bandı + kapatma. Duyuru penceresi kısa ekranda taşıyordu, düzeltildi.
- Abonelik/ödeme bilerek yok (kullanıcı kararı).

## Super Admin paneli (K-033) — tamam, kullanıcı testi bekliyor, commit edilmedi

- `/admin`: Genel bakış · Klinikler (arama, durum filtresi, sayfalı; detayda hesap, kullanım, AI, ekip, kayıt izi; "Denemeyi uzat", "Askıya al / Askıdan çıkar") · Destek erişimi (izinli kliniğin hastaları, salt okuma) · Kayıt izi (platform / klinik işlemleri, klinik filtresi, "Daha fazla").
- API: `/platform/overview`, `/platform/clinics/:id`, `/platform/clinics/:id/trial`, `/platform/audit`; askıya alma/deneme yalnız platform `owner`/`billing`. Migration yok. 90 entegrasyon testi (3 yeni).
- Headless tarayıcıda uçtan uca: yönlendirme, giriş + ilk 2FA kurulumu, klinik arama → detay → deneme uzatma (kayıt izine düştü), destek izni → hasta yan paneli, kayıt izi filtreleri, 390px mobil, çıkış. Bulunan 2 hata düzeltildi (`docs/HATALAR.md`).
- Lokal platform hesabı: `admin@klinik.test` / `PlatformAdmin2026!` (ilk girişte 2FA kurulur).

## Raporlar, Stok, İletişim (K-030, K-031, K-032) — tamam, kullanıcı test etti (2026-10-18)

Kenar çubuğunda "Yakında" menü kalmadı.

- **Raporlar** (`/reports`): Genel · Hekimler · Tedaviler · Randevular · Hastalar, ortak dönem, Excel. Hekim yalnız kendi satırını görür (`/reports/me`). AI `clinicReport` aracı (yalnız toplamlar).
- **Stok** (`/inventory`, migration `0010_inventory`): Malzemeler · Hareketler · Tedavi malzemeleri. Stok = hareket defteri; alım isteğe bağlı gider açar; tedavi "yapıldı" olunca bağlı malzemeler ilk şubeden düşer, geri alınınca iade. Kritik stok Bildirimler'de. AI `listStock` + onaylı `stock.move`.
- **İletişim** (`/messages`, migration `0011_messaging`): Hatırlatmalar (yarınki randevu, borç, taksit, gelmeyen, kontrol, doğum günü) · Gönderilenler · Şablonlar. Gönderim şimdilik manuel (WhatsApp/SMS uygulamasında hazır metin açılır); sağlayıcı F3.
- 87 entegrasyon + 29 birim testi, lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda yeni hesapla tüm sekmeler (konsol/istek hatası yok), malzeme ekleme diyaloğu, 390px mobil (yatay taşma yok).
- Lokal DB'ye 0010–0011 uygulandı. Not: lokal API `node --watch` olmadan çalışıyorsa yeni build sonrası elle yeniden başlatılmalı (eski süreç `/messages`'a 404 veriyordu).

Bekleyen F1 işleri:

1. ~~Dosya/röntgen~~ (K-035) ve ~~içe aktarma~~ (K-036) yapıldı.
2. Bulgu düzenleme, köprü aralığı (BACKLOG).
3. Randevu: süre değiştirme (alt kenardan sürükleme), hatırlatma (F3 SMS), realtime (SSE), hekim `own` kapsamı, klinik saat dilimine göre ızgara.

## F1 tamamlandı + e-posta/SMS hazırlığı (K-037…K-041) — 2026-10-19, kullanıcı testi bekliyor, commit edilmedi

Kullanıcı kararı (2026-10-19): sesli AI iptal; F1 bitirilecek; AI'daki diğer fikirler şimdilik çıkarıldı; SES e-posta ve SMS/WhatsApp için hazırlık.

- **Hekim kapsamı (K-037, migration `0015_doctor_patient_scope`):** "Yalnız kendi hastaları" ayarı artık gerçekten uygulanıyor. RLS restrictive politikalarla çalışıyor (`patient_care_team` + `app.own_scope`). Takvimde diğer randevular "Dolu" görünüyor, çakışma kontrolü kapsam dışında yapılıyor.
- **Takvim (K-038):** alt kenardan süre sürükleme; canlı güncelleme `GET /events` (SSE, Valkey pub/sub, `hooks/use-realtime.ts`); klinik saat dilimi (`wall()`/`instant()`, ayarlarda saat dilimi seçimi).
- **Odontogram (K-039):** bulgu düzenleme penceresi, Shift/"Aralık seç" ile diş aralığı, plan durumları Teklif / Kabul etti / Kabul etmedi, "Kabul edildi, randevusu yok" (Tedaviler kartı + plan kartı uyarısı + Randevu ver; `GET /treatment-plans/unscheduled`).
- **E-posta (K-040):** SES ile gönderim (`MAIL_FROM`; staging/production'da zorunlu, Kamal + deploy.yml + CI güncellendi), Türkçe metin + HTML şablonlar.
- **SMS (K-041, migration `0016_sms_integration`):** kliniğin Netgsm hesabı (Klinik ayarları → SMS, şifre şifreli), test SMS'i, İletişim'de SMS doğrudan gönderilir (hata kodları Türkçe gösterilir). WhatsApp manuel kalıyor.
- 114 entegrasyon testi (yeni: `scope.int.test.ts`, `sms.int.test.ts`, SSE, unscheduled) + birim testleri (netgsm, mail şablonları), lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda doğrulananlar: süre sürükleme (30→60 dk), SSE ile yenilemesiz güncelleme, Londra saat diliminde 10:00 → 08:00, bulgu düzenleme, 13→23 aralık seçimi, randevusu yok uyarısı/kartı + Randevu ver, SMS ayarları, hekim olarak "Dolu" blokları (hasta adı görünmüyor), 390 px'te yatay taşma yok (ayarlar sekme şeridi kaydırılabilir yapıldı).
- Lokal DB'ye 0015–0016 uygulandı.
- Açık sorular #10–#12 (SMS ticari modeli, WhatsApp Business, `MAIL_FROM`).

## F0'da bilerek ertelenenler

- Next.js panel/admin kabuğu → **kullanıcı UI'ı önce konuşmak istedi.**
- OpenTelemetry → Grafana: Sentry tracing (OTel tabanlı) şimdilik yeterli; BACKLOG.
- İlk gerçek deploy: AWS hesabı, alan adı, Cloudflare, GitHub repo kullanıcıdan bekleniyor (`docs/ACIK_SORULAR.md`, `docs/KURULUM.md` adım adım).

## AI ile günlük işlemler (K-027) — tamam, kullanıcı testi bekliyor (push edildi, b215723)

- Tek onaylı yazma aracı `runActions`: tek mesajda birden çok işlem → tek kart, "Hepsini onayla". 19 eylem (hasta, randevu ver/taşı/durum, bulgu, plan, tedavi + yapıldı, indirim, anamnez, tahsilat/iade/iptal, taksit, gider, bildirim). `@s1` ile önceki adımın kaydı. Yeni okuma araçları + `openPage`.
- 74 entegrasyon testi (yeni: onay/ret/imza, çok adım + referans, ilk hatada durma, sürümün onaydan sonra okunması, rol filtresi). Gerçek modelle 4 senaryo uçtan uca doğrulandı; headless tarayıcıda kart (masaüstü + 390px).
- **K-028 (aynı gün):** ⌘K / Ctrl+K her sayfada asistanı açar; gösterge panelinde "Günün brifingi" (bugünkü hastalar + anamnez uyarısı, borç/geciken taksit, bekleyen tedavi; satırdan "Tahsilat"/"Randevu" asistanı taslakla açar); hasta kartında "AI özet" (istek üzerine, ad/anamnez modele gitmez). 76 entegrasyon testi; gerçek modelle ve headless tarayıcıda (masaüstü + 390px) doğrulandı.
- **K-029 (aynı gün):** AI maliyeti — sayfa bağlamı mesaj metadata'sına (önbellek turlar arası tutar), `promptCacheKey`, kısa çıktı, 16 mesaj penceresi, ince şema, özet için `gpt-5.4-nano`, klinik başına aylık token sınırı (Valkey) + ayarlarda kullanım çubuğu. 7 model gerçek senaryolarla karşılaştırıldı. Kod varsayılanı gpt-5.4-mini; kullanıcı kararıyla lokal/test `.env`'de sohbet `gpt-5.4-nano` — prod öncesi yeniden değerlendirilecek (`docs/ACIK_SORULAR.md`).

## Canlıya hazırlık (K-042) — 2026-10-19, commit edilmedi

Kullanıcı kararı: müşteri yokken AWS açılmaz; alan adı birkaç gün içinde alınacak; ayrı AWS hesabı (Organizations); staging şimdilik yok; Sentry vb. izleme canlıya çıkınca bağlanacak.

- **Web deploy edilebilir oldu:** `apps/web/Dockerfile` (standalone), `infra/kamal/web.yml` (+ `web.production.yml`, `web.staging.yml`), `/up` sağlık ucu, `admin.<alan>/` → `/admin`.
- **deploy.yml:** staging `STAGING_ENABLED` ile isteğe bağlı; production API + web build/deploy/rollback; migration öncesi RDS snapshot (`infra/scripts/predeploy-snapshot.sh`, IAM `ci.tf`). CI: web imajı + Trivy (matrix), `web.yml` için `kamal config`.
- **API:** `OPENAI_API_KEY` Terraform → SSM → Kamal (`"disabled"` = kapalı), `ASSISTANT_MODEL` GitHub değişkeni; `TRUST_PROXY_HOPS` (+ `proxy-ip.int.test.ts`); kamal-proxy `forward_headers`, SSE/AI için uzun zaman aşımı + tamponsuz yanıt.
- **Web Sentry** (`@sentry/nextjs`, DSN yoksa kapalı, PHI temizleyici `lib/sentry-scrub.ts`).
- **`pnpm prod:local`:** gerçek imajlar + kamal-proxy, http://app.localhost:8090. Burada bulunan iki gerçek hata düzeltildi (HATALAR): migration imajda sessizce hiçbir şey yapmıyordu; istemci IP'si uydurulabiliyordu / proxy IP'yi hiç iletmiyordu.
- Doğrulananlar: iki imaj build + Trivy, `kamal config` (2 servis × 2 ortam), `terraform validate`, actionlint, shellcheck; provada `/up`, `/api/v1/ready`, giriş + 2FA, SSE 65 sn+ açık ve ping'ler anında, admin yönlendirmesi, migration (42 tablo).

## Sıradaki adım

1. **Kullanıcı testi:** K-035/K-036 ve bu oturumun işleri (K-037…K-041). Commit kullanıcı isteyince yapılacak.
2. F1 bitti. F3'e geçerken: BullMQ worker (SMS kuyruğu/yeniden deneme, zamanlanmış hatırlatmalar, `ensure_audit_partitions`), Netgsm teslim raporu, ACIK_SORULAR #10/#11 kararları.
3. **AWS (ilk pilot klinik gelince):** kullanıcı alan adını alır + ayrı AWS hesabı (Organizations) + Activate başvurusu → `docs/KURULUM.md` adımları (staging'siz) → ilk deploy → Sentry (EU) + uptime izleme.
