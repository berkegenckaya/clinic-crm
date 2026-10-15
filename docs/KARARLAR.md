# Kararlar

Her karar: bağlam → karar → neden / alternatifler. Kodda `K-xxx` ile anılır. Karar değişirse eskisi silinmez, "Yerini aldı: K-yyy" eklenir.

## K-001 Modüler monolit

Tek API süreci, net modül sınırları (identity, tenancy, patients, platform, audit; ileride scheduling, clinical, billing, messaging…). Modüller birbirinin tablosuna yazmaz. **Neden:** tek geliştirici için mikroservis operasyon yükü 5×; doğru sınırlar sonradan servise bölmeyi mümkün kılar.

## K-002 NestJS 12 + Fastify, TypeScript 6, SWC

NestJS 12 ESM; CLI TypeScript ~6.0'a sabitli olduğundan repo TS 6.0 kullanır (TS 7 değil). Derleme SWC ile (decorator metadata). **Alternatif:** Go/.NET — frontend ile tip paylaşımı olmadığı için elendi.

## K-003 PostgreSQL 18 + Drizzle 0.45

Postgres 18 yerleşik `uuidv7()` için. Drizzle kararlı 0.45 (1.0 beta). RLS, EXCLUDE, partition gibi Drizzle'ın ifade edemediği kısımlar elle yazılan SQL migration'larında. **Açık nokta:** RDS'te PG 18 varlığı ilk `terraform plan`'da doğrulanacak (`docs/ACIK_SORULAR.md`).

## K-004 Supabase yok; kendi auth

Kullanıcı kararı: kritik sistem, tam kontrol. Auth API içinde: argon2id, 15 dk access JWT (httpOnly cookie), rotasyonlu refresh + yeniden kullanım tespiti (aile iptali, 10 sn sekme yarışı toleransı), double-submit CSRF, 5 hatalı denemede 15 dk kilit, TOTP 2FA (owner/admin/doctor zorunlu).

## K-005 API sözleşmesi zod; OpenAPI zod'dan

`nestjs-zod` Nest 12'yi desteklemiyor → kendi `ZodPipe`; `@ZodBody/@ZodQuery` hem doğrular hem `z.toJSONSchema(..., openapi-3.0)` ile belgeler. Auth/izin dokümanı da guard'ın kullandığı dekoratörlerden üretilir. Swagger `/api/docs`, **production'da varsayılan kapalı** (`SWAGGER_ENABLED`).

## K-006 Tenant izolasyonu: uygulama + RLS, üç DB rolü

Her istek `DbService.tx` ile transaction içinde `SET LOCAL app.actor_type/actor_id/clinic_id`; tüm tenant tablolarında RLS `ENABLE + FORCE`. Roller: `clinic_migrator` (sahip, yalnız migration), `clinic_app` (NOBYPASSRLS), `clinic_readonly`. Çocuk tablolar bileşik FK `(clinic_id, x_id)` ile başka kliniğin satırına bağlanamaz. İstisna: `invitations` ve `support_access_grants` FORCE değil — SECURITY DEFINER aramaları klinik seçilmeden çalışmalı (`clinic_app` için RLS yine geçerli).

## K-007 Platform (Super Admin) ayrı realm; destek erişimi klinik izniyle

Ayrı tablo, ayrı cookie (`pat/prt/pcsrf`), ayrı JWT tipi, 2FA zorunlu. Hasta verisi yalnız `support_access_grants` (klinik sahibi verir, süreli, read/write) ile; RLS `phi_access()` grant'i ikinci kez kontrol eder. Platform işlemleri kliniğin audit log'unda görünür.

## K-008 Audit log: append-only, aylık partition

`clinic_app` UPDATE/DELETE yetkisi yok; hasta görüntüleme dahil. Yalnız id ve alan adları, asla kişisel veri. Partition'lar 3 ay ileri oluşturulur, `DEFAULT` partition güvenlik ağı; aylık oluşturma işi worker'a (F3) — `docs/BACKLOG.md`.

## K-009 Rol her istekte DB'den

Token'daki rol güvenilmez; `MembershipService` rol + klinik durumunu 30 sn önbellekle okur. Rol değişikliği/deaktivasyon/askıya alma bu sürede (askıya almada anında) etkili. Oturum iptali aynı instance'ta anında.

## K-010 Hata ve log politikası

`SafeExceptionFilter` beklenmeyen hatalarda yalnız sınıf adı, Postgres kodu/constraint ve route şablonunu loglar (Drizzle hataları sorgu parametrelerini içerir). Sentry: `dataCollection` ile kullanıcı, cookie, header, gövde, query, DB parametreleri ve **stack frame yerel değişkenleri** kapalı (SDK varsayılanı açık!) + `scrubEvent` ikinci katman. RDS: `log_parameter_max_length=0`.

## K-011 Türkçe arama

`app.normalize_search()`: `tr-x-icu` ile lower (I→ı, İ→i) + unaccent + ı→i. `patients.search_text` üretilen kolon + trigram GIN. Telefon libphonenumber ile E.164, varsayılan bölge TR.

## K-012 TC kimlik numarası

AES-256-GCM (`DATA_ENCRYPTION_KEY`) + arama/tekillik için HMAC-SHA256 (`LOOKUP_HMAC_KEY`). API asla geri döndürmez (`hasNationalId`). KMS'e taşıma backlog'da.

## K-013 Altyapı: AWS Frankfurt, EC2 + RDS, load balancer yok

Kullanıcı kararı (bütçe): t4g.medium tek host + RDS db.t4g.small (~$75–80/ay). Cloudflare → kamal-proxy. ALB/ECS ~100+ klinikte, aynı imajlarla. Veri AB'de; yurt dışı aktarım KVKK standart sözleşme ile.

## K-014 Deploy: Kamal, SSH yalnız SSM üzerinden, migration ayrı adım

Port 22 kapalı; Kamal SSH'ı `aws ssm start-session` ile tünellenir + deploy anahtarı. Secrets dosyaları yalnız SSM okuma komutu içerir. Migration, yeni imajla host'ta tek seferlik container olarak `clinic_migrator` ile koşar; migrator şifresi uygulama ortamına hiç girmez. İmaj bir kez build edilir, staging → production aynen terfi eder.

## K-015 Terraform düzeni ve CI kimliği

`bootstrap` (state bucket, S3 native lock) → `global` (ECR, OIDC, CloudTrail, bütçe, SNS, SES) → `envs/{staging,production}` (`modules/environment`). GitHub → AWS yalnız OIDC; rol güveni GitHub Environment'a bağlı. Restore tatbikatı ayrı rol + reviewer'sız `production-ops` ortamı. Üretilen sırlar SSM'de; değerleri şifreli state'te de bulunur (kabul edilen ödünleşim).

## K-016 Staging

t4g.small, Postgres Kamal accessory (RDS yok), hafta içi 08–20 (İstanbul) açık; deploy kapalı host'u önce başlatır.

## K-017 Runtime imajı

`node:24-trixie-slim`; npm/npx/corepack silinir (yalnız onların bağımlılıklarında CVE vardı). RDS CA paketi checksum'lı eklenir, bağlantı `verify-full`. CI'da Trivy HIGH/CRITICAL (düzeltilmişse) kırar.

## K-018 Klinik paneli arayüzü

Kullanıcı kararı: shadcn/ui (radix, nova preset) + kullanıcının verdiği tema (`apps/web/app/globals.css`, renkler değiştirilmez); açık/koyu/sistem (kendi sağlayıcımız, `lib/theme.ts`). Kabuk: koyu `inset` sidebar, ikonlara daralır (`collapsible="icon"`), üstte klinik seçici, "Yeni hasta" hızlı butonu (`/patients?new=1`), altta kullanıcı menüsü (tema, güvenlik, çıkış). Yapılmamış modüller menüde pasif + "Yakında"; **sahte veri gösterilmez**. URL'ler İngilizce, metinler Türkçe. Menü öğeleri izne göre gizlenir (yalnız UI; API zorlar). Panel kapısı `components/panel/panel-shell.tsx`: 401 → /login, 2FA kurulumu → /two-factor, klinik yok → /select-clinic. Veri çekme TanStack Query, istemci bileşenleri; `useSearchParams` kullanan sayfalar `Suspense` içinde (cacheComponents).

Hasta güncellemesinde isteğe bağlı alanlar `null` kabul eder (alan boşaltma); web yalnız değişen alanları gönderir.

## K-019 Randevu takvimi

Kullanıcı kararları (2026-10-14): gün görünümünde **ünit sütunları** (+ hafta görünümü), hekim filtresi; varsayılan slot **15 dk** (`clinics.settings.slotMinutes`: 10/15/20/30); **sade durumlar**: `scheduled`, `completed`, `cancelled`, `no_show`. **Çakışma: uyar ama izin ver** — API, aynı ünit veya hekimde çakışma varsa `force` yoksa `409 APPOINTMENT_OVERLAP` + çakışan randevuları döner; UI onay ister, `force: true` ile kaydeder (audit `meta.forced`). İptal/gelmedi slotu boşaltır. Kesin engelleme sonra değerlendirilecek (ACIK_SORULAR #9).

Şema: `app.appointments` — `(clinic_id, branch_id, unit_id)` birleşik FK ile ünit hem aynı klinik hem aynı şubeye ait olmak zorunda; hasta ve hekim (membership) de birleşik FK. RLS hasta verisi politikası (`phi_access`). Hekim olabilecek roller: owner, admin, doctor. Silme fiziksel (randevu tıbbi kayıt değil), iptal tercih edilir.

## K-020 Odontogram ve tedavi planı

Kullanıcı kararları (2026-10-14):

- **Anatomik diş çizimleri** (SVG, kron + kök; üst/alt çene, FDI 18…28 / 48…38), dişe tıkla → yüzey seç (M/O/D/B/L, okluzal görünüm 5 parçalı daire). Süt dişleri (51–85) anahtarla.
- **Hazır katalog + fiyat**: Türkçe tedavi listesi (kategori + ad + kapsam: diş/yüzey/çene/ağız) kayıtta kliniğe kopyalanır; fiyatlar boş gelir (resmî TDB kod/fiyatı uydurulmaz), klinik doldurur, ekler/pasifleştirir. Mevcut klinikler için "Varsayılan listeyi yükle" (liste boşsa).
- **Mevcut durum ayrı katman**: bulgular (çürük, eksik, dolgu, kanal, kron, implant, köprü, kırık…) ile tedaviler (planlandı/yapıldı) şemada ayrı renklerle.
- **Birden çok plan + onay**: alternatif planlar (taslak → onaylandı / reddedildi), kalemler planlandı → yapıldı / iptal; onaylı plan F2'de tahsilata bağlanır.

Planlanan şema: `treatment_catalog` (tenant RLS: `clinic_id = current_clinic_id()`; `price` bigint kuruş + `currency`), `tooth_findings`, `treatment_plans` (`version`), `treatment_plan_items` (ad/fiyat anlık kopya, `tooth`, `surfaces text[]`, `done_at`, `done_by` membership) — bu üçü PHI politikası (`phi_access`). İzinler: okuma `clinical.read`, yazma `clinical.write`, katalog yönetimi `clinic.settings.manage`. UI: hasta kartında "Tedavi" sekmesi (üstte şema + katman anahtarı, altta planlar), ayarlarda "Tedavi kataloğu".

Uygulama (2026-10-14, migration `0006_clinical`):

- `treatment_catalog` tenant politikası; bulgular/planlar/kalemler `phi_access`. Diş no ve yüzeyler DB'de CHECK ile doğrulanır (FDI 11–48, 51–85; yüzey M/O/D/B/L).
- Katalog kayıtta kliniğe kopyalanır (`CatalogService.seed`), fiyatlar boş. Planda kullanılan katalog kalemi silinmez (409 `CATALOG_ITEM_IN_USE`), pasifleştirilir.
- Tedavi ekleme: dişe/yüzeye bağlı kapsamda seçilen her diş için ayrı kalem; ad + fiyat kopyalanır (katalog sonradan değişse de plan etkilenmez).
- İş kuralları: kalem yalnız **onaylı** planda "yapıldı" olur (`PLAN_NOT_APPROVED`); yapılmış kalemi olan plan taslağa/reddedildiye dönemez ve silinemez (`PLAN_HAS_DONE_ITEMS`); reddedilen plan salt okunur (`PLAN_LOCKED`); onaylı plandan kalem silinmez, iptal edilir; fiyat yalnız "planlandı" kalemde değişir (`ITEM_NOT_PLANNED`, F2 tahsilatı için).
- Audit meta'sına bulgu türü/tedavi adı yazılmaz (sağlık verisi), yalnız alan adları/sayı.
- Renkler yalnız tema token'ları: bulgular chart-4 (çürük) / chart-3 (kırık) / chart-5 (mevcut restorasyon); tedaviler chart-1 (planlandı) / chart-2 (yapıldı).

Kullanım kolaylığı turu (2026-10-14, migration `0007_treatment_effects`):

- Katalogda **"Yapılınca şemada"** (`effect`): tedavi yapıldı olunca bulgu otomatik güncellenir — dolgu o yüzeylerdeki çürük/kırığı kaldırıp dolgu yazar, çekim dişi "eksik" yapar, implant "eksik"i kaldırır, kanal/kron ilgili bulguyu ekler. Varsayılan listede eşlemeler hazır; mevcut kliniklere migration ile isimden eşlendi. Eklenen bulgu kaleme yazılır (`applied_finding_id`); "geri al" yalnız onu siler, kaldırılan çürük geri gelmez (bilinçli basitlik).
- **"Bugün yapıldı"**: tedavi eklerken tek adımda yapıldı kaydedilir, taslak plan otomatik onaylanır. Taslak plandaki kalemde ✓ → tek onay penceresi (plan onaylanır + işaretlenir). API kuralı (yapıldı için onaylı plan) değişmedi.
- Plan sorumlu hekimi sonradan düzenlenebilir; otomatik açılan plana giriş yapan hekim atanır. Katalog fiyatı yoksa fiyat boş bırakılabilir (₺0).
- Sık kullanılanlar: şemada diş seçince "Hızlı ekle" düğmeleri (bu tarayıcıda son kullanılanlar, localStorage; yoksa şemaya etkisi olan ilk tedaviler).
- Tedaviler sayfasında satırdan işlem (yapıldı / iptal / geri al, teklif → onayla) ve "Geri al"lı bildirim; satıra tıklayınca hastanın Tedavi ekranı yan panelde açılır.
- Hasta Tedavi sekmesinde **Tedavi geçmişi**: gün gün "diş · tedavi · yapan hekim · plan"; diş seçiliyse yalnız o dişlerin geçmişi.

## K-021 Anamnez

Kullanıcı kararı (2026-10-14): standart form + serbest not, klinik özelleştirmesi yok (ileride).

- Şema `@clinic/contracts` `anamnesisSchema`: sistemik hastalıklar (16 sabit anahtar) + diğer, alerjiler (penisilin, lokal anestezik, NSAİİ, lateks, diğer ilaç) + ayrıntı, ilaçlar (metin), işaretler (kan sulandırıcı, bifosfonat, gebe, emziriyor, sigara, alkol), ameliyatlar, not. Etiketler web'de (`lib/anamnesis.ts`).
- Saklama: mevcut `patient_anamnesis` (jsonb, append-only, PHI RLS) — migration gerekmedi. Her kayıt yeni sürüm; en yenisi güncel, "Geçmiş" panelinde eski sürümler.
- İzin: okuma `clinical.read` (muhasebe göremez), kaydetme `patients.write` (asistan/sekreter formu girebilsin).
- Audit: `anamnesis.view`, `anamnesis.record`; meta'da içerik yok.
- Kritik uyarılar (alerji, kan sulandırıcı, bifosfonat, gebelik, kalp/kanama/radyoterapi kırmızı; diğerleri turuncu) hasta başlığında ve Tedaviler yan panelinde rozet.

## K-022 Dışa aktarma (PDF / Excel)

Kullanıcı kararları (2026-10-14):

- **PDF = yazdırma sayfası**: `/print/patients/:id?doc=plan&plan=…|history|file` — panel kabuğu yok, her zaman açık tema, A4, tarayıcıdan "PDF olarak kaydet". Belgeler: tedavi planı/teklif (şema + kalemler + toplam/yapılan/kalan + bilgilendirme + imza alanları), yapılan tedaviler, hasta dosyası (kimlik, anamnez, şema + bulgular, planlar, geçmiş, randevular). Sunucuda PDF (e-posta/WhatsApp ile gönderim) F3'te.
- **Excel = CSV** (UTF-8 BOM + `;`, Türkçe Excel çift tıkla açar; `=+-@` ile başlayan hücreler formül enjeksiyonuna karşı kaçışlanır): Tedaviler (filtrelenmiş görünüm), Hastalar (tümü, `reports.view`), Randevular (takvimde görünen aralık).
- Veri tarayıcıda zaten okunabilen uçlardan gelir; API yalnız kaydı tutar: `POST /patients/:id/exports` (`patient.export`, meta: tür, plan id) ve `POST /exports` (`list.export`, meta: tür, adet; listeye göre izin `LIST_EXPORT_PERMISSION`).

## K-023 Tedaviler sayfası: hastaya göre gruplama

Kullanıcı kararı (2026-10-14): çok hastada okunabilirlik için liste hasta bazında gruplanır (satır: hasta, kalem sayısı, hekimler, bekleme süresi / son yapılma, toplam; tıkla → kalemler ve satır işlemleri). Filtreler: arama (hasta adı, dosya no, tedavi adı), tedavi türü (katalog kategorisi), bekleme süresi (30+/90+ gün; 30+ turuncu, 90+ kırmızı), yapılanlarda dönem (bu ay, geçen ay, son 3 ay, bu yıl, tarih aralığı); sıralama tutar/en eski/en yeni/ad. Filtreleme istemcide, sunucudan gelen en çok 500 kalem üzerinde (aşılırsa altbilgide uyarı; sunucu tarafı sayfalama BACKLOG).

## K-024 Finans (F2): tahsilat, borç, taksit, indirim, gider, hakediş

Kullanıcı kararları (2026-10-15):

- **Borç tedavi yapılınca oluşur**: hasta borcu = yapılan kalemlerin net tutarı (fiyat − indirim, `done_at` tarihinde). Onaylı planın yapılmamış kalemleri "planlanan" olarak ayrıca gösterilir, borca girmez. Önceden alınan para avans (eksi bakiye) olur.
- **Tahsilat hasta bakiyesine** girer; isteğe bağlı plan etiketi taşır. Kalem bazında eşleştirme yok.
- **Yalnız TL** (DB'de `currency` var, arayüz TRY).
- İlk sürümde: tahsilat + iade, borçlular, kasa (gün sonu), makbuz, **taksit/vade planı**, **indirim**, **giderler**, **hekim hakedişi**.

Uygulama:

- `payments` (PHI politikası, hastaya bağlı): `kind` payment/refund, `method` cash/card/transfer/other, `paid_at`, makbuz no (`next_counter(…,'receipt_no')`), `collected_by` membership. **Silinmez**, gerekçeyle iptal edilir (`cancelled_at/by/reason`); iptal edilen hareket bakiyeye girmez.
- İndirim kalemde: `treatment_plan_items.discount` (kuruş, ≤ fiyat). Fiyat gibi yalnız "planlandı" kalemde değişir. Plan indirimi (yüzde/tutar) planlanan kalemlere fiyat oranında dağıtılır (`POST /treatment-plans/:id/discount`, `clinical.write`).
- Taksit: `installment_plans` + `installments` (PHI). Hastada aynı anda bir aktif plan. Ödenme durumu hesaplanır: planın başlangıcından sonraki net tahsilatlar taksitlere vade sırasıyla dağıtılır → ödendi / kısmi / gecikti / bekliyor.
- Giderler: `expenses` (tenant politikası, hasta verisi değil), sabit kategoriler; fiziksel silme + audit.
- Hakediş: dönemde yapılan net tutar × `doctor_profiles.commission_rate_bp`. Hekim = planın sorumlu hekimi, yoksa işaretleyen. Oran hakediş ekranından düzenlenir (`finance.write`).
- İzinler: hasta hesabını görme ve tahsilat `finance.collect` (asistan dahil); iptal, taksit planı, gider, hakediş `finance.write`; klinik geneli listeler/özet `finance.read`. Hekim finans görmez.
- Audit meta'sında yalnız tür/yöntem; tutar ve not yok.

## K-025 Bildirimler ve taksit takibi

Kullanıcı kararları (2026-10-15): uygulama içi bildirim (başlıkta zil + `/notifications` sayfası); ilk türler **taksit vadesi/gecikmesi**, **randevular**, **bekleyen tedaviler**; her kullanıcı **okundu yapar / erteler**, iş bitince bildirim kendiliğinden kalkar. Finans'a **Taksitler** sekmesi, gösterge paneline **Hatırlatmalar** kartı.

- Bildirimler saklanmaz, her istekte veriden hesaplanır (worker gerekmez); yalnız üyenin işareti `notification_states` (membership + `key`, tenant RLS) tablosunda. Anahtar yalnız id içerir: `inst.overdue:<id>`, `inst.due:<id>`, `appt.today|tomorrow:<gün>`, `appt.noshow:<id>`, `plan.waiting:<planId>:<gün>` (yeni bekleme dönemi yeniden bildirir).
- Kurallar: taksit vadesine 3 gün kala "yaklaşıyor", geçince "gecikti" (acil); son 7 günde gelmeyen ve yeni randevusu olmayan hasta; onaylı planda 30+ gündür işlem yok ve ileri randevu yok → bekleyen tedavi. Bugünkü/yarınki randevu sayısı bilgi bildirimi.
- Görünürlük izinle: taksit `finance.collect`, randevu `appointments.read`, tedavi `clinical.read`; hekim yalnız kendi takvimini/planlarını görür. Web dakikada bir yeniler (push/SSE yok, BACKLOG).
- Taksitler sekmesi `GET /finance/installments` (ödenmemiş taksitler, vade sırası); taksit durumları klinik genelinde toplu hesaplanır (`FinanceService.schedules`).

## K-026 AI asistan (salt okuma, fonksiyon çağırma)

Kullanıcı kararları (2026-10-15): sağ altta balon widget + aynı sohbeti açan `/assistant` sayfası; Vercel AI SDK + ucuz bir OpenAI modeli; yalnız fonksiyon çağırma (araçlar), cevaplar bileşen/kart olarak. KVKK: **modele en az veri** ve **klinik ayarıyla açılır** (varsayılan kapalı).

- Uç: `POST /assistant/chat` (AI SDK UI mesaj akışı, SSE), `GET /assistant/status`. API'de `assistant` modülü; model `ASSISTANT_MODEL` (varsayılan `gpt-5.4-mini`), anahtar `OPENAI_API_KEY` — yoksa 503 `ASSISTANT_UNAVAILABLE`. Klinikte `settings.aiAssistant` kapalıysa 403 `ASSISTANT_DISABLED`. 20 istek/dk.
- Araçlar REST uçlarıyla aynı servis metotlarını üyenin actor'üyle çağırır (RLS, audit); rolün izni olmayan araç modele hiç sunulmaz. Araçlar: findPatients, showPatient (kişi kartı: telefon vb., modele yalnız var/yok), listAppointments, listDebtors, patientTreatments, patientAccount, listInstallments, financeSummary, waitingTreatments. Yazma aracı yok.
- Veri azaltma: araç sonucunun tamamı yalnız tarayıcıdaki karta gider; modele `toModelOutput` ile sayı/tutar/saat özeti ve satır başına hasta id'si (UUID; "bu hasta" gibi devam sorularında aynı hastayı kullanabilmesi için, kullanıcı geri bildirimi 2026-10-15) gider. İstisna: adıyla aranan hastanın adı + dosya no (id seçmek için). OpenAI'de `store: false`. Sohbet sunucuda saklanmaz, tarayıcı belleğinde (sayfa yenilenince silinir); audit'e içeriksiz `assistant.ask`, hasta açan araçlar `patient.view` yazar.
- Loglar: AI SDK'nın varsayılan hata logu istek gövdesini (prompt) yazdığı için kapatıldı; yalnız hata sınıfı + HTTP durumu loglanır.

### K-026 devamı: bağlam, kart işlemleri, onaylı yazma, öneriler (2026-10-15)

Kullanıcı isteği: daha doğal ve işlevsel asistan.

- **Sayfa bağlamı:** widget her soruyla açık sayfayı gönderir (`context`: yol, açık hasta kartının id'si, takvim günü; ad yok). Hasta kartında "borcu var mı?" isim gerektirmez; açılış önerileri o hastaya göre.
- **Kart işlemleri:** satır menüsü (Ara, WhatsApp, Tahsilat al, Randevu ver, Hasta kartı) mevcut `PaymentDialog` / `AppointmentDialog` pencerelerini açar; randevu satırında Geldi/Gelmedi (aynı PATCH ucu). İzinler UI'da gizlenir, API zorlar.
- **Onaylı yazma:** `createAppointment`, `recordPayment` araçları AI SDK `toolApproval: "user-approval"`; sohbette onay kartı (Onayla/Vazgeç), onaylanmadan çalışmaz. Onay istekleri `JWT_SECRET`'tan türetilen anahtarla HMAC imzalı (`experimental_toolApprovalSecret`): istemcide değiştirilmiş onay çalışmaz (test var). Çakışmada `APPOINTMENT_OVERLAP` koduyla model boş saat önerir (`force` yok). `findFreeSlots`: şube çalışma saatleri (yoksa Pzt–Cmt 09–18), klinik takvim aralığı, ünit + isteğe bağlı hekim doluluğu. İptal/düzenleme/iade yok.
- **Sonraki soru önerileri:** son cevabın kullandığı araçlara göre istemcide üretilir (model çağrısı yok), izne göre süzülür.
