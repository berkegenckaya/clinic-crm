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

## K-027 AI asistanla günlük işlemler (tek onaylı `runActions`)

Kullanıcı kararları (2026-10-16): amaç AI ile her günlük işlemi yapabilmek. Kapsam "günlük işler hepsi" — hariç: ekip/rol, destek erişimi, güvenlik, hasta silme, klinik ayarları, katalog, şube/ünit. Tek mesajda birden çok işlem → **tek toplu onay kartı**. Ses sonraya (bas-konuş → metin kutusu → düzenle → gönder; OpenAI ucuz transcribe modeli).

- **Tek yazma aracı `runActions`** (`createAppointment` / `recordPayment` kaldırıldı): `{ steps: [{ id: "s1", action, input }] }`, 1–10 adım. `toolApproval: "user-approval"` + K-026'daki HMAC onay imzası. Eylemler `@clinic/contracts` `ASSISTANT_ACTIONS` (izin + açıklama + zod şeması); rolün izni olmayan eylemler şemanın birleşimine hiç girmez. API `assistant/assistant.actions.ts`: her eylem REST ucuyla aynı servis metodunu üyenin actor'üyle çağırır (RLS, audit).
- Eylemler: hasta ekle/düzenle; randevu ver/taşı/durum; bulgu ekle/sil; plan oluştur/düzenle/indirim; tedavi ekle (planId yoksa hastanın açık planı, yoksa yeni plan; `done`)/satır güncelle; anamnez (mevcut kayıt korunur, ekle/çıkar birleştirilir); tahsilat/iade, tahsilat iptali; taksit planı oluştur/iptal; gider; bildirim okundu/ertele.
- **`@s1` referansı:** bir adım önceki adımın oluşturduğu kaydı kullanır (yeni hasta → randevu). Adımlar sırayla çalışır; ilk hatada durur, kalanlar `skipped`. Adımlar arası atomik değil (her servis kendi tx'i); kart hangi adımın yapıldığını gösterir.
- **Sürüm:** `version` isteyen güncellemeler güncel sürümü onaydan sonra kendisi okur (model sürüm bilmez).
- Tutarlar modelde TL, API'de kuruş; saatler klinik saat diliminde gün + SS:DD.
- Yeni okuma araçları: `patientAnamnesis` (modele yalnız var/yok ve sayı), `patientChart` (bulgu id + diş + tür), `listPayments`, `listNotifications` (key'ler), `clinicResources`, `searchCatalog`, `openPage` (sayfaya gider; yazdırma belgeleri için düğme — açılır pencere engeline takılmasın diye).
- **Veri azaltma güncellemesi:** değişiklik yapabilmesi için model artık plan/satır/bulgu/tahsilat/randevu id'lerini ve tedavi adı + diş numarasını görür (hasta adı yok, opak patientId ile). Anamnez içeriği modele gitmez. Yeni hasta eklerken kullanıcının yazdığı ad/telefon zaten kullanıcı mesajında modele gider.
- Talimat: sabit kurallar önde, tarih/sayfa/araç listesi sonda (sağlayıcı önbelleği). `stopWhen` 10 adım.
- Web: `components/assistant/action-plan.tsx` — adım başına satır, adlar sohbetteki önceki kartlardan (`ChatLabels`) ya da API'den; randevu taşımada önce → sonra; bittikten sonra satır başına durum + bağlantı (hasta kartı, takvim, makbuz …) ve panel sorgularının yenilenmesi.

## K-028 AI'ın proaktif tarafı: ⌘K, günün brifingi, hasta özeti

Kullanıcı kararı (2026-10-16): AI özellikleri ön planda; önerilen sıranın ilk adımı (⌘K + hasta özeti + sabah brifingi).

- **⌘K / Ctrl+K:** _(K-053'te hızlı aramaya geçti; asistan arama penceresinin son satırında)_ her panel sayfasında asistanı açar/kapatır, imleç kutuda. `/assistant` sayfasında o sayfanın kutusuna odaklanır. `openAssistant(taslak)` (lib/assistant): asistanı açar ve kutuya **gönderilmeyen** bir taslak koyar; üye tamamlayıp kendisi gönderir.
- **Günün brifingi** (`GET /assistant/briefing`, `appointments.read`; model çağrısı yok, AI kapalıyken de çalışır): gösterge panelinin en üstünde, eski "Bugünkü randevular" kartının yerine. Bugünkü (iptal hariç) randevular + hasta başına anamnez uyarıları (`clinical.read`), borç / geciken taksit (`finance.collect`), onaylı planda bekleyen tedavi sayısı (`clinical.read`). İzni olmayan alan yanıtta hiç yoktur. Satırdaki "Tahsilat" / "Randevu" düğmeleri (AI açıksa ve izin varsa) asistanı taslakla açar → işlem K-027 onay kartından geçer.
  - Anamnez toplu okunur (`AnamnesisService.currentMany`) ve gösterilen her hasta için `anamnesis.view` audit'i yazılır; bu yüzden sorgu pencere odağında yenilenmez (5 dk taze).
- **Hasta özeti** (`POST /assistant/patients/:id/summary`, `patients.read`, AI açık olmalı, dakikada 20): hasta kartı Bilgiler sekmesinde "AI özet" kartı, yalnız "Özet çıkar"a basınca tek model çağrısı (`generateText`, `store: false`). Modele giden: son 2 yılın ziyaret sayısı/son ziyaret/gelmeme sayısı/sıradaki randevu (gün, saat, başlık), tedavi adı + diş no + gün (yapılan / onaylı bekleyen / onaysız önerilen), hesap toplamları ve geciken taksit. **Ad, iletişim, anamnez gitmez.** Audit: `patient.view` + `assistant.summary`.

## K-029 AI maliyeti: önbellek, kullanım sayacı, aylık sınır, model seçimi

Kullanıcı isteği (2026-10-16): AI harcaması en az olsun; daha ucuz modeller değerlendirilsin.

- **Ölçüm:** bir model adımı ≈ 5,3 bin giriş tokenı (kurallar ~1,2 bin, okuma araçları ~1,3 bin, `runActions` ~2,7 bin); bir mesaj 2–3 adım. Sabit önek her istekte aynı olduğu için OpenAI önbelleğinden gelir (~%90–95, onda bir fiyat). Asıl maliyet: önbelleğe alınamayan çıktı (akıl yürütme dahil) ve model fiyatı.
- **Önbellek dostu istem:** sayfa bağlamı sistem talimatından çıkarıldı. Her kullanıcı mesajının `metadata.context`'inde gelir, modele o mesajın başında `[Bağlam — …]` notu olarak verilir. Böylece önceki turlar bayt bayt aynı kalır ve önbellekten okunur. `promptCacheKey = assistant-<rol>` (aynı kurallar + araçlar aynı önbelleğe yönlenir; önekte klinik verisi yok).
- **Daha kısa çıktı:** `textVerbosity: "low"`; "onaylarsanız kaydedeceğim" cümlesi kaldırıldı (kart kendini anlatır; model bu cümleyi yazıp aracı çağırmayı unutuyordu).
- **Geçmiş penceresi:** model bir sohbetin son 16 mesajını görür (bir kullanıcı mesajından başlayarak); arayüz hepsini tutar.
- **Şema:** modele giden araç şemalarından uzun regex'ler, uzunluk sınırları ve `$schema` çıkarılır (`slimSchema`); doğrulama zod ile aynen. Ölçünce kazanç küçük çıktı (OpenAI bunları zaten modele göstermiyor) ama zararsız.
- **Hafif model:** tek seferlik metin (hasta özeti) `ASSISTANT_LIGHT_MODEL` (varsayılan `gpt-5.4-nano`, ~5 kat ucuz). Sohbet `ASSISTANT_MODEL` (varsayılan `gpt-5.4-mini`) kalır. GPT-5 dışı modellere `reasoningEffort`/`textVerbosity` gönderilmez.
- **Kullanım sayacı + aylık sınır:** her çağrının token'ı (içeriksiz) loglanır ve Valkey'de `assistant:usage:<klinik>:<ay>` altında sayılır. "Faturalanan token" = önbelleksiz giriş + önbellekli giriş/10 + çıktı. `ASSISTANT_MONTHLY_TOKENS` (varsayılan 10 milyon ≈ 3.000 mesaj) dolunca sohbet ve özet `429 ASSISTANT_QUOTA` döner, brifing çalışır. Klinik ayarlarında "Bu ayki kullanım" çubuğu. Valkey yoksa sayım atlanır, istek engellenmez.
- **Model karşılaştırması** (aynı 9 gerçek senaryo, sonuç veritabanından doğrulandı, tek tur): gpt-5.4-mini 8/9, ~$0,0028/mesaj, 5,2 sn · gpt-5.4-nano 8/9, ~$0,0013, 6,9 sn · gpt-5-mini 8/9, ~$0,0018, 8,0 sn (boş saati yanlış "dolu" dedi) · gpt-5-nano 5/9 · gpt-4.1-mini 4/9 (tedavi yerine bulgu ekledi, randevuyu atladı). gpt-4o-mini 5/9 (~$0,0017) · gpt-4.1-nano 3/9. Karar: sohbet gpt-5.4-mini (klinik/finans kaydı yazıyor, hata pahalı), özet gpt-5.4-nano; nano'ya geçmek tek env değişikliği. Kullanıcı kararı: test ortamında sohbet de nano; prod öncesi yeniden değerlendirilecek.

## K-030 Raporlar: tek sayfa, soru başına sekme, yalnız toplamlar

Kullanıcı isteği (2026-10-15): kenar çubuğundaki "Yakında" menüler doldurulacak.

- `/reports` sekmeleri: Genel (ciro = yapılan tedavi, net tahsilat, gider, kasa farkı, yeni hasta, randevu, teklif kabulü; önceki döneme göre), Hekimler, Tedaviler, Randevular (durum, yoğun gün/saat ısı haritası, ünit doluluğu, ortalama ön süre), Hastalar (kaynak, cinsiyet, yaş, aktif/geri gelen). Dönem tüm sekmelerde ortak; Excel'e aktarma.
- API `GET /reports/overview|doctors|treatments|appointments|patients` (`reports.view`), `GET /reports/me` (`reports.own`: hekim yalnız kendi satırı). Migration yok, mevcut tablolardan salt okuma.
- Servis hasta adı döndürmez; bu yüzden AI asistanın `clinicReport` aracı sonuçları modele verebilir (TL'ye çevrilir, satırlar kırpılır — `reportForModel`).

## K-031 Stok: hareket defteri, tedaviye bağlı malzeme düşümü

- Migration `0010_inventory`: `inventory_items` (kategori, birim, kritik seviye, birim maliyet, tedarikçi, kod), `inventory_movements` (şube bazında; `in` / `out` / `count` / `use`), `treatment_materials` (katalog tedavisi ↔ malzeme + miktar). Hasta verisi değil: tenant RLS.
- **Stok = hareketlerin toplamı** (şube başına); sayım (`count`) farkı hareket olarak yazılır. Alım (`in`) istenirse aynı tx'te Finans gideri açar (`FinanceService.insertExpense`).
- **Tedavi "yapıldı" → bağlı malzemeler kliniğin ilk şubesinden düşer** (`use`, `plan_item_id` ile); geri alınınca iade edilir (`InventoryService.consume/release`, `ClinicalService` içinden).
- İzinler: `inventory.read` tüm roller; `inventory.write` sahip, yönetici, asistan.
- Kritik seviyedeki malzeme Bildirimler'e `stock_low` olarak düşer; anahtar kalan tam birim sayısını taşır, stok azaldıkça okunmuş uyarı yeniden çıkar.
- AI: `listStock` okuma aracı + `stock.move` onaylı eylemi (K-027 kartı).

## K-032 İletişim: hatırlatma listeleri, şablonlar, mesaj kaydı (manuel gönderim)

- Migration `0011_messaging`: `message_templates` (amaç, kanal, metin; tenant RLS), `messages` (gönderilen metin + telefon, durum; **hasta verisi politikası** `phi_access`).
- Hatırlatmalar: yarınki randevular, borçlular, taksitler, gelmeyenler, kontrol çağrısı, doğum günü (`GET /messages/audience`). Şablon değişkenleri metne doldurulur, seçilenler kuyruğa alınır.
- **Sağlayıcı şimdilik `manual`:** sunucudan hiçbir şey çıkmaz; her mesaj WhatsApp (`wa.me`) ya da telefonun SMS uygulamasında hazır açılır, gönder'e üye basar ve "gönderildi" işaretler. SMS/WhatsApp Business sağlayıcısı (F3) `deliver`'ı değiştirir; İYS/pazarlama rızası kontrolü o zaman eklenir.
- İzin `messages.send`: sahip, yönetici, asistan, muhasebe (hekim yok). Audit meta'sında yalnız sayı/amaç/kanal/durum.

## K-033 Super Admin paneli: /admin, ayrı oturum, hasta verisi yalnız destek izniyle

Kullanıcı kararı (2026-10-18): AWS en sona; önce Super Admin. Kapsam: Genel bakış + Klinikler, Destek erişimi, Kayıt izi. Platform ekibi yönetimi sonraya.

- **Konum:** aynı web uygulamasında `/admin` (giriş `/admin/login`, ilk girişte `/admin/two-factor`). Tek build/deploy; canlıda istenirse `admin.` alt alan adına yönlendirilir. Aynı tema, başlıkta "Platform" rozeti, kenar çubuğunda "Platform yönetimi".
- **Oturum:** platform realm'i (`pat/prt/pcsrf`, K-007). Web'de `platformApi` (lib/api), `usePlatformMe`; proxy `/admin/*` için `pcsrf` çerezine bakar. Klinik ve platform oturumu aynı tarayıcıda birbirinden bağımsız.
- **API (migration yok):** `GET /platform/overview` (durum sayıları, son 30 gün kayıt, 7 gün içinde biten denemeler, son 7 günde kullanan klinik, aktif destek izni, aylık AI token toplamı), `GET /platform/clinics` (+ sahip, son personel işlemi), `GET /platform/clinics/:id` (üyeler, 30 günde işlem sayısı, AI kullanımı/sınırı), `POST /platform/clinics/:id/trial` (bitiş günü İstanbul gün sonu; askıdaki klinik askıda kalır), `GET /platform/audit` (klinikler arası, ad çözümlü, `platformOnly`/`actorType`/`clinicId`, `before` ile sayfalı).
- **Neler görünür:** klinik, üyelik ve kullanıcı (personel) bilgisi, audit (zaten PHI'sız, K-008), Valkey'deki AI sayaçları. Hasta sayısı bile gösterilmez: RLS platforma hasta tablolarını izinsiz açmaz ve bunun için bir istisna açılmadı. "Son kullanım" audit'teki son personel işleminden.
- **Platform rolleri:** askıya alma/açma ve deneme uzatma yalnız `owner` ve `billing` (`PLATFORM_ROLE`); `support` görüntüler ve destek erişimini kullanır. `createAdmin` rol alır (CLI varsayılanı `owner`).
- **Destek erişimi:** geçerli izinler listesi → klinik → hasta arama (salt okuma) → yan panelde hasta kimlik bilgileri. Her liste ve kart kliniğin audit'ine yazılır (mevcut uçlar).

## K-034 Super Admin operasyonları: modüller, AI kotası, notlar, kullanıcı desteği, duyurular, sistem

Kullanıcı kararı (2026-10-18): öneri listesinden 2, 3, 4, 6, 7, 8, 9 yapıldı. Abonelik/ödeme (5) bilerek dışarıda (F6). Platform ekibi yönetimi (1) sonraya.

- **Migration `0012_platform_ops`:** `clinic_accounts` (klinik başına tek satır: `tags`, `ai_monthly_tokens`, `ai_bonus_tokens` + `ai_bonus_month`, `features` jsonb, yalnız kapalı modüller `{inventory:false}`), `clinic_notes`, `announcements`, `app.migration_status()` (SECURITY DEFINER; API rolü `drizzle` şemasını okuyamıyor). Platform alanları `clinics` tablosuna konmadı: klinik personeli o satırı güncelleyebiliyor, `clinic_accounts`'a ise yalnız platform yazar (RLS).
- **RLS:** `clinic_accounts`: klinik kendi satırını okur, yazma yalnız platform. `clinic_notes`: yalnız platform; klinik görmez, kliniğin audit'ine yazılmaz. `announcements`: platform hepsini görür; klinik kullanıcısı yalnız şu an yayında olan ve kendine (ya da herkese) gidenleri.
- **Modül kapatma (8):** `assistant`, `inventory`, `messaging`, `reports`. Kapalı modülün izinleri (`FEATURE_PERMISSIONS`) guard'da `FEATURE_DISABLED` ile reddedilir. Controller'lara ayrı dekoratör eklenmedi, izin adı modülü belirliyor. `/auth/me` bu izinleri listeden çıkarır (kenar çubuğu kendiliğinden gizler) ve `disabledFeatures` döner. AI araçları ve `runActions` adımları da aynı izin filtresinden geçer. Asistan `allowed` ile kapanır. Veri silinmez. Tedavi "yapıldı" olunca stok düşümü stok kapalıyken de çalışır (bilerek).
- **Ayar okuma:** `ClinicAccountService` (CoreModule, global), 30 sn TTL önbellek. Platform değişikliği aynı süreçte hemen geçerli olur, diğer süreçlerde en geç 30 sn içinde.
- **AI kotası (6):** etkin sınır = (kliniğe özel ?? env varsayılanı) + o ayın bonusu. 0 = sınırsız. Bonus yalnız girildiği ay (klinik saat dilimi) geçerli. Genel bakış toplamı `AssistantUsage.counts()` ile alınır, klinik başına sınır sorgusu yapılmaz.
- **Rol kuralları:** etiket ve not her platform rolü. Modül ve kota `owner`/`billing`. Kullanıcı desteği ve duyurular `owner`/`support`. Not silme yazarı ya da `owner`.
- **Kullanıcı desteği (2):** şifre sıfırlama bağlantısı (`AuthService.sendPasswordReset`), kilit açma, tüm oturumları kapatma, 2FA sıfırlama (oturumlar da kapanır; kullanıcı globaldir, diğer kliniklerini de etkiler, UI uyarır), sahiplik devri (eski sahip `admin` olur). Üyelik yazma RLS'de platforma kapalı. Devir, kliniğin bağlamında `system` aktörüyle yapılır, audit satırı platform yöneticisini yazar. Hepsi kliniğin audit'ine `platform.member_*` olarak düşer.
- **Başlangıç hunisi (7):** audit'teki ilk `patient.create` / `appointment.create` / `payment.create` / `invitation.create` kayıtlarından hesaplanır, hasta tablosu okunmaz. "Takılan klinik": deneme/aktif, 7 günden eski, 7 gündür personel işlemi yok.
- **Duyurular (9):** tüm klinikler ya da seçili liste, başlangıç ve bitiş zamanı, "Bitir". Panelde `Alert` bandı olarak görünür. Kullanıcının kapattığı id'ler `localStorage`'da tutulur.
- **Sistem (4):** DB/Valkey gecikmesi, DB boyutu ve sürümü, uygulanan/toplam migration (`_journal.json` ile), ileriye hazır audit bölümü, son 24 saatin 5xx sayısı (süreç içi sayaç, `SafeExceptionFilter`; tek API örneği için doğru, ikinci örnekte Valkey'e taşınmalı), entegrasyon durumu (OpenAI, Sentry, e-posta, SMS).

## K-035 Hasta dosyaları: röntgen, fotoğraf, belge (S3 presigned, lokalde disk)

Kullanıcı kararı (2026-10-18): F1'in kalanı; sıra dosya/röntgen → içe aktarma → randevu eklentileri → odontogram devamı.

- **Tablo:** F0'dan beri boş duran `patient_files` genişletildi (migration `0013_patient_files`: `title`, `notes`, `thumb_key`, `status`, `updated_at`; tür listesi: panoramik/periapikal/bitewing/sefalometrik röntgen, CBCT, ağız içi/dışı fotoğraf, tarama, belge, onam, laboratuvar, diğer). RLS 0002'den beri hasta verisi politikası.
- **Akış:** `POST /patients/:id/files` satırı `pending` açar ve imzalı yükleme adresi döner → tarayıcı dosyayı doğrudan depoya `PUT` eder (ilerleme çubuğu) → `POST /patient-files/:id/complete` nesnenin var olduğunu ve **bildirilen boyutla birebir aynı** olduğunu kontrol eder, `ready` yapar. Bekleyen satır listede görünmez; yükleme başarısızsa web satırı siler.
- **Depo:** `S3_BUCKET` varsa S3 (Terraform'daki private, KMS'li, sürümlü kova; EC2 rolüyle), yoksa `STORAGE_DIR` klasörü. Yerel depo da aynı akışı kullanır: API `/api/v1/storage/<imzalı belirteç>` ile PUT/GET sunar (HMAC, 15 dk yükleme / 1 saat önizleme). staging/production'da `S3_BUCKET` yoksa API başlamaz. Kamal `FILES_BUCKET` değişkeninden okur.
- **Önizleme:** resimler için tarayıcı 480 px JPEG küçük resim üretip ayrıca yükler (sunucuda resim işleme yok). DICOM/zip/STL/HEIC/TIFF önizlemesiz, indirilir.
- **Güvenlik:** kabul edilen türler listesi (HTML/SVG/script yok). Yerel depo yanıtları `nosniff` + (PDF hariç) `CSP: sandbox`. Dosyayı açmak/indirmek kısa ömürlü bağlantıyla olur ve `patient_file.view` / `patient_file.download` audit'ine yazılır; dosya adı ve not audit'e girmez. Silme yumuşak (`deleted_at`), nesne saklama süresince kalır.
- **İzinler:** görme `clinical.read`; yükleme/düzenleme/silme `patients.write` (asistan da röntgen yükleyebilir; muhasebe göremez).
- **Arayüz:** hasta kartında **Dosyalar** sekmesi: sürükle-bırak çoklu yükleme (tür dosya adından tahmin edilir, diş no ve çekim tarihi), Röntgen/Fotoğraf/Belge ve diş filtresi, kartlı ızgara, görüntüleyici (yakınlaştırma, kaydırma, döndürme, parlaklık/kontrast, röntgende negatif, ←/→ ile gezinme).
- Lokal geliştirmede Next rewrite'ı gövdeyi varsayılan 10 MB'ta kesiyordu → `experimental.proxyClientMaxBodySize: "110mb"` (AWS'de dosya doğrudan S3'e gider).

## K-036 Rakipten içe aktarma: hasta + randevu (Excel/CSV)

- **Dosya tarayıcıda okunur:** `.xlsx` (fflate + DOMParser, ilk sayfa; tarih hücreleri Excel seri sayısı olarak gelir ve çevrilir), `.csv` (ayraç `;` `,` sekme tahmini; UTF-8 değilse Windows-1254). Eski `.xls` okunmaz, kullanıcıya xlsx/CSV olarak kaydetmesi söylenir. Sunucuya dosya gitmez, yalnız eşlenmiş satırlar (500'lük gruplar).
- **Sütun eşleştirme:** başlık adlarından otomatik (Türkçe karakter/noktalama bağımsız), kullanıcı değiştirebilir; her alanın yanında örnek değer. Randevuda dosyadaki hekim/ünit adları klinikteki üyelere/ünitelere eşlenir (ad eşleşirse otomatik).
- **Önce kontrol:** "Kontrol et" aynı uçları `dryRun: true` ile çağırır; sunucu her şeyi gerçekten yapıp işlemi geri alır, bu yüzden önizleme birebir doğrudur. Sonra "N kayıt aktar".
- **Satır satır:** her satır kendi savepoint'inde; hatalı satır (geçersiz telefon/e-posta/TC, ad yok, tarih okunamadı …) atlanır ve satır numarasıyla listelenir, liste CSV indirilebilir.
- **Tekrar yok:** yeni `patients.external_ref` (eski programdaki hasta no; migration `0014_patient_import`, klinik içinde tekil). Hasta eşleşmesi: hasta no → TC → telefon + ad. Randevu hastası: hasta no → telefon (+ad) → tam ad (tekse). Aynı hasta + aynı başlangıç saati olan randevu "zaten kayıtlı" sayılır. Aynı dosyayı iki kez yüklemek bir şey çoğaltmaz.
- **Randevu:** saat klinik saat diliminde duvar saati olarak gelir, sunucu çevirir. Süre: süre sütunu, yoksa bitiş saati, yoksa 30 dk. Durum yazısı (geldi/gelmedi/iptal …) çevrilir; boşsa geçmiş → `completed`, gelecek → `scheduled`. Çakışma kontrolü yapılmaz (geçmiş kayıt). İsteğe bağlı "bulunamayan hastaları oluştur".
- **Yer ve yetki:** Klinik ayarları → **İçe aktarma** (`clinic.settings.manage`: sahip, yönetici). `POST /imports/patients`, `POST /imports/appointments`. Her kayıt kendi `patient.create` / `appointment.create` audit'ini (`meta.imported`) ve toplu `import.*` satırını (yalnız sayılar) yazar.

## K-037 Hekim "yalnız kendi hastaları" kapsamı (RLS)

Kullanıcı kararı (2026-10-19): F1 bitirilecek. Klinik ayarındaki "Hekimler hangi hastaları görür?" seçeneği K-018'den beri arayüzde vardı ama uygulanmıyordu.

- **Kendi hastası:** hekimin kaydettiği hasta + randevusunun ya da tedavi planının hekimi olduğu hastalar. Liste `app.patient_care_team` tablosunda tutulur. Tabloyu yalnız veritabanı tetikleyicileri doldurur: hasta oluşturan, randevu hekimi, plan hekimi. Bağlantı silinmez (migration `0015_doctor_patient_scope`, mevcut veri geri dolduruldu).
- **Uygulama yeri veritabanı:** API, rolü `doctor` olan ve klinik ayarı `own` olan üye için `app.own_scope = membershipId` yazar (`MembershipService` önbelleği, ayar değişince klinik önbelleği temizlenir). `patients` ve hasta id'li tüm PHI tablolarında (randevu, bulgu, plan, ödeme, taksit planı, anamnez, dosya, mesaj) **RESTRICTIVE** politika `app.patient_in_scope(patient_id)` ister. Böylece liste, arama, rapor, asistan, her şey kendiliğinden sınırlanır.
- `patient_care_team` RLS'i açık ama FORCE değil (K-006 istisnası, izolasyon testinde listelendi). Okuyan SECURITY DEFINER fonksiyonu sahibin yetkisiyle çalışır, böylece politika özyinelemeye girmez. `clinic_app` bu tabloya yazamaz.
- **Takvim:** çakışma kontrolü kapsam dışında çalışır (`withoutOwnScope`, yalnız id/saat döner), başkasının hastasıyla çakışma sessiz kalmaz. Hekim takvimde diğer randevuları hasta bilgisi olmadan "Dolu" görür (`GET /appointments/busy`).
- Yönetici ve sahip her zaman her şeyi görür. Asistan ve muhasebe etkilenmez.

## K-038 Takvim: süre sürükleme, canlı güncelleme (SSE), klinik saat dilimi

- **Süre:** randevu bloğunun alt kenarı sürüklenir, slot adımına oturur, sürerken yeni bitiş ve süre gösterilir. Kayıt `PATCH endsAt` ile yapılır, çakışma onayı aynen çalışır.
- **Canlı güncelleme:** `GET /events` (SSE, `clinic.read`). Olay yalnız "ne değişti" bilgisini taşır (`{type:"appointments", branchId}`), hasta verisi taşımaz. Tarayıcı ilgili sorguları normal uçlardan yeniden çeker; doktor kapsamı ve izinler böylece korunur. Yayın Valkey pub/sub (`rt:clinic:<id>`) üzerinden yapılır, ikinci API örneğine hazırdır. Valkey yoksa olay yalnız aynı sürece gider. Akış 10 dakikada bir kapanır (iptal edilen oturum açık kalmasın); 25 sn'de bir ping gönderilir. Tarayıcı yeniden bağlanınca kaçan değişiklikler için bir kez yeniler.
- **Saat dilimi:** takvim hesapları "duvar saati" Date'leriyle yapılır (`wall()` / `instant()`, `lib/calendar.ts`). Tarayıcının saat dilimi ne olursa olsun kliniğin saati gösterilir; yaz saati geçişleri de dahil test edildi. Klinik ayarlarına saat dilimi seçimi eklendi; API geçersiz IANA adını reddeder. Kapsam: takvim, randevu diyaloğu ve listeleri, hasta randevuları. Kasa ve finans günleri hâlâ tarayıcı gününü kullanır (Türkiye'deki kliniklerde aynıdır).

## K-039 Odontogram devamı

- **Bulgu düzenleme:** "Mevcut durum" listesinde satıra tıklayınca tür, yüzeyler ve not düzenlenir, silme de oradadır. `PATCH /findings/:id` zaten vardı.
- **Diş aralığı (köprü):** Shift+tıklama ya da "Aralık seç" ile son tıklanan dişten bu dişe kadar aynı çenedeki tüm dişler seçilir. Köprü yine diş başına kalem olarak eklenir (üye başı fiyat), şema köprü bulgusunu bitişik dişlerde çizgiyle birleştirir.
- **Plan durum adları:** Taslak/Onaylı/Reddedildi yerine **Teklif / Kabul etti / Kabul etmedi**. Veritabanı değerleri aynı kaldı (`draft/approved/rejected`).
- **Kabul edildi, randevusu yok:** `GET /treatment-plans/unscheduled` (`clinical.read`). Listede kabul edilmiş planda bekleyen kalemi olup ileri tarihli `scheduled` randevusu olmayan hastalar, en eski kabulden başlayarak yer alır (bekleyen tutar, hekim, son geliş). Tedaviler sayfasında kart olarak (hekim filtresine uyar), hasta kartında plan üstünde uyarı olarak görünür. İkisinde de "Randevu ver" var (`BookAppointmentDialog`, plan hekimi önceden seçili). Teklif yazdırma ve imza alanı K-022'den beri vardı.

## K-040 E-posta: Amazon SES

- `MailService` `MAIL_FROM` varsa SESv2 `SendEmail` ile gönderir (EC2 rolü; IAM izni ve alan adı kimliği/DKIM Terraform'da zaten vardı). Yoksa development'ta loglar, testte bellekte tutar. **staging/production'da `MAIL_FROM` zorunlu** (API başlamaz). Kamal `MAIL_FROM` GitHub değişkeninden okur. İsteğe bağlı `SES_CONFIGURATION_SET`.
- Gönderim hatası isteği düşürmez (davet/sıfırlama tekrar istenebilir). Log ve Sentry'ye yalnız e-posta türü ve hata adı yazılır, adres ve bağlantı yazılmaz.
- Şablonlar (`mail-templates.ts`): doğrulama, şifre sıfırlama, davet (klinik adıyla). Hepsi düz metin + sade HTML, HTML'e giren değerler kaçışlanır.
- Kalan iş (AWS kurulunca): SES sandbox çıkışı, bounce/complaint için configuration set + SNS.

## K-041 SMS sağlayıcısı: kliniğin kendi Netgsm hesabı (hazırlık)

- **Klinik başına hesap** (`clinic_integrations`, migration `0016_sms_integration`): Netgsm kullanıcı adı, onaylı başlık ve AES-GCM ile şifrelenmiş API şifresi. Şifre yalnız yazılır, API hiçbir zaman döndürmez. Ayar Klinik ayarları → **SMS** sekmesinde (`clinic.settings.manage`). "Test SMS'i gönder" kişinin kendi numarasına gider, hasta kaydı oluşturmaz, sonucu `verifiedAt` / `lastError` olarak saklar.
- **Gönderim:** hesap açıksa İletişim'de SMS kanalı `queued` olarak kaydedilir ve commit'ten hemen sonra tek Netgsm isteğiyle (REST v2 `/sms/rest/v2/send`, Basic auth; alan adları Netgsm'in resmî SDK'sından doğrulandı) gönderilir. Satır `sent` (jobid → `provider_ref`) ya da `failed` (Netgsm kodu) olur. Türkçe karakter varsa `encoding: "tr"` gönderilir. Ticari amaçlar (kontrol çağrısı, doğum günü) `iysfilter: "11"`, diğerleri `"0"` ile gider. Yalnız TR cep numaraları (`+905…`) kabul edilir.
- WhatsApp manuel kalır (Business API şablon onayı ister, ACIK_SORULAR #11).
- Kuyruk ve yeniden deneme F3'te (BullMQ worker) gelecek. Şimdilik istek içinde, 15 sn zaman aşımıyla çalışıyor; 200 mesajlık toplu gönderim tek istek. Teslim raporu (`/sms/rest/v2/report`) sonraya kaldı.
- Testler sahte bir Netgsm sunucusuyla çalışır (`NETGSM_API_URL`).

## K-042 Canlıya hazırlık: web servisi, staging'siz akış, yerel prova

Kullanıcı kararı (2026-10-19): müşteri yokken AWS açılmaz (boşta ≈ $75–85/ay); kod hazır tutulur, ilk pilot klinik gerçek veri girmeye karar verince (ya da AWS Activate kredisi gelince) production kurulur. Mevcut AWS hesabı başka projede → AWS Organizations altında ayrı üye hesap. Staging şimdilik yok.

- **Web ikinci Kamal servisi** (`infra/kamal/web.yml`, `clinic-web`): Next.js `output: "standalone"`, `apps/web/Dockerfile` (API imajıyla aynı desen, npm silinir). kamal-proxy `/api/*`'ı API'ye, kalan her şeyi web'e yollar; sağlık ucu `/up`. `admin.<alan>/` → `/admin` (`proxy.ts`, `ADMIN_HOST`).
- **kamal-proxy ayarları:** `forward_headers: true` (TLS açıkken varsayılan kapalı; kapalıyken herkes proxy'nin IP'siyle görünürdü), API'de `response_timeout: 3600` + yanıt tamponlama kapalı (SSE ve AI akışı; yerelde ping'lerin anında geçtiği doğrulandı).
- **İstemci IP'si:** `TRUST_PROXY_HOPS=2` (Cloudflare + kamal-proxy). Önceden `trustProxy: true` X-Forwarded-For'un en solunu, yani istemcinin uydurabileceği değeri alıyordu (IP bazlı sınırlar atlatılabilirdi). Ayar yoksa (lokal/test) eski davranış.
- **Staging isteğe bağlı:** `deploy.yml`'de staging yalnız `STAGING_ENABLED=true` iken; yoksa production job'u imajları kendisi build eder (ECR etiketleri değişmez olduğu için yalnız staging atlandıysa). Production her zaman reviewer onaylı.
- **Staging yerine güvenceler:** her production migration'ından önce RDS manuel snapshot (`infra/scripts/predeploy-snapshot.sh`, son 10 tutulur; deploy rolüne yalnız `clinic-crm-production-predeploy-*` için izin) ve `pnpm prod:local` (iki gerçek imaj + kamal-proxy aynı yönlendirmeyle, `infra/docker-compose.prod.yml`; S3/SES yerine lokal depo ve log).
- **AI anahtarı:** Terraform `openai_api_key` → SSM `OPENAI_API_KEY` (boşsa `"disabled"`, env.ts anahtarsız sayar); model GitHub değişkeni `ASSISTANT_MODEL` (yoksa kod varsayılanı).
- **Web Sentry:** `@sentry/nextjs`; DSN yoksa kapalı. Tarayıcı DSN'i build'de gömülür (`WEB_SENTRY_DSN` → `NEXT_PUBLIC_SENTRY_DSN`), kaynak haritaları yalnız `SENTRY_AUTH_TOKEN` varsa yüklenir ve sunulmaz. KVKK: `dataCollection` kapalı, olaylarda URL yalnız yol (id'ler `:id`, query yok), hata mesajı yalnız API kodu ise kalır, breadcrumb'lardan yalnız gezinme/istek yolu (tıklama metni ve konsol yok), replay ve tracing yok (`apps/web/lib/sentry-scrub.ts`).

## K-043 Demo sunucusu: Oracle Always Free + Cloudflare Tunnel, 2FA'sız demo modu

Kullanıcı kararı (2026-10-20): potansiyel müşterilere demo için ücretsiz bir sunucu. Vercel Hobby ticari kullanıma kapalı ve mimariye (NestJS + SSE + Valkey + Postgres 18) uymuyor; bunun yerine `prod:local` yığını tek bir Oracle Always Free ARM VM'de (`infra/docker-compose.demo.yml`, `infra/scripts/demo-server.sh`).

- **Erişim:** Cloudflare Tunnel (kullanıcı onayladı). Sunucuda port açılmaz, IP görünmez, alan adı olmadan https; trafik AWS'deki gibi Cloudflare üzerinden gelir (`TRUST_PROXY_HOPS=2`). Alan adı yokken hızlı tünel (adres yeniden başlatmada değişir), sonra sabit adlı tünel.
- **`DEMO_MODE=true`:** klinik rollerine 2FA kurulumu zorunlu değil (`mfaRequiredFor`), ziyaretçi paylaşılan demo şifresiyle girer. Super Admin'de 2FA zorunlu kalır; 2FA'yı kendisi açan kullanıcıdan kod istenir. `NODE_ENV` staging/production iken API bu ayarla başlamaz.
- **Veri:** yalnız sahte (`demo-data.sql`); `reset` tüm klinik verisini silip yeniden yükler. Gerçek hasta verisi bu sunucuya girmez (KVKK: yurt dışı/AB sunucusu, yedek yok).

## K-044 Çok dikeyli mimari: diş + veteriner tek platformda

Kullanıcı kararı (2026-10-21): olası bir veteriner müşterisi var. Veteriner ayrı bir ürün gibi görünecek (**ayrı ürün adı + alan adı, yeşil/teal tema**), ama ayrı repo ya da ayrı API olmayacak. Kod, DB şeması, API ve web uygulaması tek; iki ürün aynı imajla, aynı sunucuda çalışır. Plan: `~/.claude/plans/veteriner-eklentilerini-planlayal-m-bunu-snoopy-moonbeam.md` (fazlar V0–V4, BACKLOG'da).

- **`clinics.vertical`** (`dental` | `vet`, varsayılan `dental`; migration `0017_vertical`). Kayıtta belirlenir, sonra değişmez (`clinics_vertical_guard` tetikleyicisi). Kayıt şemasında `vertical` alanı var; web bunu kaydolunan host'un markasından gönderir.
- **Guard:** `@ForVertical("dental"|"vet")` + `@RequirePermission`. Diğer dikeyin uçları `403 VERTICAL_MISMATCH` alır. Dikey, `MembershipService` önbelleğinden (`clinicStatus` ile aynı sorgu) okunur, ek sorgu yapılmaz. Yeni izin eklenmedi.
- **Dişe kilitli uçlar:** bulgular (`/findings`, `/patients/:id/findings`) ve anamnez. Katalog, plan ve plan kalemleri ortak: veterinerde "hizmet" olarak kullanılır. Katalog kapsamına `general` eklendi. Veterinerde kalemlere diş, yüzey ya da çene verilirse `INVALID_LOCATION` döner. Kayıtta dikeye göre katalog yüklenir (`DEFAULT_VET_CATALOG`, 32 hizmet, fiyatsız).
- **Asistan:** veterinerde `patientAnamnesis` aracı ile `finding.*` ve `anamnesis.update` eylemleri sunulmaz (`DENTAL_ONLY_ACTIONS`).
- **Web:** marka giriş öncesinde host'tan gelir (`VET_HOST`, lokalde herhangi bir `vet.` host'u, ör. `vet.localhost:3000`). Proxy her sayfayı host'a göre içeride `/<dikey>/…` yoluna rewrite eder (adres çubuğu değişmez). Kök layout `app/[vertical]/layout.tsx` dikeyi `next/root-params` ile okur ve `<html data-vertical>` değerini sunucuda yazar; böylece renk sıçraması olmaz ve iki marka da build'de prerender edilir. `headers()` kök layout'ta kullanılmaz, kullanılırsa tüm sayfalar dinamik olur. Girişten sonra `SessionGate` kliniğin dikeyini kullanır (`/auth/me` → `vertical`). Ürün adı `NEXT_PUBLIC_VET_BRAND_NAME` değişkeninden gelir (yoksa "Clinic CRM Vet"). Tema token'ları `globals.css` içinde `:root[data-vertical="vet"]` ve `:root.dark[data-vertical="vet"]` altında; yalnız renkler değişir. Veterinerde Anamnez sekmesi, Tedavi sekmesi (odontogram), Dışa aktar menüsü ve Tedaviler menüsü gizli; hasta kartı ayrı bileşendir (K-045).

## K-045 Veteriner: sahip–hayvan, hizmetler (V1)

Kullanıcı kararları (2026-10-21, tasarım turu): yeni hasta tek pencerede (üstte sahip seç/yeni sahip, altta hayvan); tahsilat hayvan seçilerek alınır (sahip kartında "Tahsilat al" hayvanı sorar, otomatik dağıtım yok); sahip zorunlu, barınak/belediye "kurum" sahip olarak girilir; Hizmetler sekmesi "yapılanlar listesi + hızlı ekle", teklif yalnız gerekince.

- **Veri (migration `0018_veterinary`):** `clients` (çekirdek tablo, `kind` = `person` | `organization`; kişide soyad zorunlu, TC şifreli; sayaç `client_file_no`), `patients.client_id` (dental'de boş), `animal_profiles` (PK `patient_id`; tür, ırk, renk, kısır, mikroçip — klinikte tekil, uyarılar `text[]`, vefat). Hayvanın adı `patients.first_name`; doğum tarihi ve cinsiyet de `patients`'ta.
- **Kopyalama, `contactFor` yerine:** hayvanın `last_name` ve `phone_e164` değerleri sahibin soyadı (kurumda adı) ve telefonunun kopyasıdır. Sahip güncellenince `PatientsService.syncOwner` hepsini günceller, hayvan başka sahibe taşınınca yenisi yazılır. Böylece arama, hatırlatmalar, asistan kartları ve listeler değişmeden çalışır. Bilinen sınır: "yalnız kendi hastaları" kapsamındaki bir hekim sahibin telefonunu değiştirirse, kapsam dışındaki hayvanlara kopyalanmaz (RLS).
- **RLS:** iki tablo da hasta verisi politikasında. `animal_profiles` için K-037 restrictive `patient_in_scope`. `clients` için restrictive `client_in_scope`: kapsam yoksa ya da sahibi bu kullanıcı kaydettiyse veya görünür bir hayvanı varsa geçer. Görünür hayvanı `patients` RLS'i zaten süzer.
- **API (`veterinary` modülü, `@ForVertical("vet")`, mevcut `patients.*` izinleri):** `/clients` (liste: hayvan sayısı ve `finance.collect` yetkisi varsa toplam bakiye; arama ad, telefon ya da hayvan adıyla), `/clients/:id` (hayvanlar + bakiyeleri), `PATCH`, `DELETE` (hayvanı varsa `CLIENT_HAS_PATIENTS`), `/clients/:id/account` (`finance.collect`; hayvan hesapları yan yana, hareketler birleşik), `POST /animals` (`clientId` ya da yeni `client` ile, tek işlem), `GET/PATCH /patients/:id/animal` (profil + sahip; profili olmayan hastada PATCH profili oluşturur, `SPECIES_REQUIRED`). Vet'te `GET /patients` her satırda `animal` ve `owner` döndürür ve sahibin adıyla da arar.
- **Hizmetler:** `POST /patients/:id/services` (klinik modülü, vet). Hizmet, hastanın tek `services` planına (`treatment_plans.kind`, hasta başına tekil) "yapıldı" olarak yazılır. Plan onaylı ve hekimsizdir; hakediş kalemi yapan kişiye (`done_by`, varsayılan oturumdaki üye) gider. Plan uçları bu planı değiştiremez (`PLAN_LOCKED`) ve listelemez; kalem iptali normal kalem ucuyla yapılır. `GET /treatment-plan-items?patientId=` eklendi. Teklifler mevcut plan kartıyla hazırlanır; veterinerde diş sütunu ve şema yoktur, kabul eden "Sahibi" olarak geçer, baskıda sahip imzalar.
- **Web:** `components/vet/*` (hayvan kartı `next/dynamic` ile ayrı parça), `/clients` ve `/clients/[id]` (hayvan kartları, "Hayvan ekle", Hesap sekmesi), hasta listesi ve seçicide tür/sahip ("Pamuk (Kedi) — Ahmet Yılmaz"), menüde "Sahipler". Kilo, aşı, muayene ve reçete V2/V3'te gelecek.

## K-046 Veteriner: aşılar ve aşı hatırlatması (V2)

Kullanıcı kararları (2026-10-21, tasarım turu): aşı türünde "ilk seri + tekrar" takvimi; aşı yapılınca bağlı hizmet varsayılan olarak ücretlendirilir (kaldırılabilir); hatırlatma vadeden 7 gün önce listeye düşer, gün sayısı ayarlanır; yeni doz aynı aşının önceki bekleyen kaydını otomatik kapatır.

- **Veri (migration `0019_vaccinations`):** `vaccine_types` (klinik ayarı, tenant politikası; ad, türler `text[]` (boş = tümü), `series_doses` 1–6, `series_interval_days`, `booster_days` (boş = tekrar yok), `catalog_id` bağlı hizmet, aktif). `vaccinations` (hasta verisi politikası + K-037 `patient_in_scope`; ad kopyası, `dose` (seri dozu; boş = tekrar/tek doz), `series_doses` kopyası, `given_on`, `next_due_on`, lot, üretici, not, `doctor_id` (bakım ekibine trigger'la girer), `plan_item_id`, `superseded_by`). `messages.purpose`'a `vaccine_due` eklendi (CHECK genişletildi, geriye uyumlu).
- **Takvim:** `suggestDose` (önceki dozdan bir sonraki; seri bitince boş) ve `nextDueDate` (seri sürerken seri aralığı, sonra tekrar aralığı) `@clinic/contracts`'ta; API ve form aynı fonksiyonu kullanır. Elle verilen doz/tarih hesaplananın yerine geçer; `nextDueOn: null` = hatırlatma yok.
- **Önceki dozun kapanması:** bir hayvanda aynı aşının (tür id'si, listede olmayan aşıda ad) yalnız en son tarihli kaydı açık kalır, diğerleri `superseded_by` ile ona bağlanır. Her ekleme, tarih değişikliği ve silmeden sonra yeniden hesaplanır; geriye dönük eski bir kayıt girmek açık olanı kapatmaz, son kaydı silmek öncekini yeniden açar.
- **Ücret:** `charge` ve türün bağlı hizmeti varsa `ClinicalService.addServiceIn` aynı işlemde Hizmetler'e "yapıldı" kalemi yazar (fiyat katalogdan). Aşı kaydı silinince bu kalem iptal edilir (`updateItemIn`). Formda geçmiş tarihli kayıtta "Ücretlendir" kapalı gelir.
- **Varsayılanlar:** 7 aşı/uygulama (karma köpek/kedi 3 doz 21 gün + yıllık, kuduz yıllık, bronşin, FeLV 2 doz, iç parazit 90 gün, dış parazit 30 gün), ilk `GET /vaccine-types`'ta katalogdaki aynı adlı hizmete bağlanarak kopyalanır (mesaj şablonları gibi). Kullanılmış tür silinemez (`VACCINE_TYPE_IN_USE`), pasif yapılır.
- **API (`veterinary` modülü, vet):** `/vaccine-types` (liste `clinical.read`, yönetim `clinic.settings.manage`), `/patients/:id/vaccinations`, `/vaccinations/:id` (`clinical.read/write`), `GET /vaccinations/due?window=overdue|week|month|all` (gecikmiş en çok 365 gün, ileri 30 gün; ölü hayvan ve silinmiş hasta hariç; sayılar, sahip, sonraki randevu, mesaj değişkenleri ve son hatırlatma).
- **Hatırlatma:** İletişim'de `vaccines` listesi (yalnız vet, `AUDIENCE_VERTICALS`): `settings.vaccineReminderDays` (varsayılan 7) gün kala ile 60 gün gecikme arası. Aşı hatırlatması bilgilendirme sayılır (başlanmış aşı takvimi), ticari ileti değil; avukata soruldu (HUKUK). Vet'te tüm listelerde `{ad} {soyad}` sahibin adıdır (kurumda `{ad}` kurum adı, `{soyad}` boş), `{hayvan}` hayvanın adı, `{asi}` aşı. Vet klinikleri kendi varsayılan şablonlarını alır; daha önce şablonu kopyalanmış vet kliniğine `vaccine_due` şablonu eklenir. `renderMessage` noktalama öncesindeki boşluğu siler.
- **Web:** hayvan kartında "Aşılar" sekmesi (takvim özeti, tablo, Aşı yap / Düzenle / Hatırlatmayı kapat / Sil) ve Bilgiler'de özet kartı; menüde "Aşılar" (`/vaccinations`: Gecikmiş · Bu hafta · 30 gün · Tümü, arama, tür, satırdan WhatsApp/SMS hatırlatma ve Randevu ver); gösterge panelinde "Yaklaşan aşılar"; Klinik ayarları → Aşılar (hatırlatma günü, aşı listesi); aşı karnesi `/print/patients/:id?doc=vaccines` (export türü `vaccine_card`).

## K-047 Vitrin modu: panelin API'siz, salt okunur önizlemesi

Kullanıcı isteği (2026-10-21): tanıtım sitesinde hero altındaki statik ekran görüntüsü yerine gerçek panel gezilebilsin, hiçbir şey kaydedilmesin, arkasında DB/sunucu olmasın; "ufak bir deneme" — az veri.

- **Tek kesme noktası:** `NEXT_PUBLIC_SHOWCASE=1` ile derlenen `apps/web` (`pnpm --filter @clinic/web build:showcase`, çıktı `.next-showcase/`). `lib/api.ts` `request()` istekleri `lib/showcase` modülüne verir: GET'ler yakalanmış yanıtlardan, yazmalar `403 SHOWCASE_READ_ONLY` (mevcut `toast.error(errorMessage(e))` noktaları "Bu bir önizleme…" gösterir). İzin listesi: `POST /exports`, `POST /patients/:id/exports` (CSV/PDF çalışsın), `POST /assistant/patients/:id/summary` (örnek veriden şablon metin). Eksik uç `SHOWCASE_NO_FIXTURE` + konsol uyarısı.
- **Veri gerçek yanıt şekliyle:** elle fixture yazılmadı; `infra/scripts/showcase/seed.sh` lokal dev DB'de iki SAHTE klinik kurar (diş: `demo-data.sql` 60 hastayla; vet: `seed-vet.mjs` API üzerinden 16 sahip/22 hayvan, `vet-team.sql`, `backdate.sql`), `capture.mjs` panelin okuduğu uçları `apps/web/lib/showcase/data/{dental,vet}.json`'a yazar (≈1 MB / 0,8 MB, gzip ≈100 KB). API yanıtı değişirse `pnpm showcase:capture` yeniden çalıştırılır. Liste uçları (randevu, ödeme, gider, tedavi kalemi, mesaj, stok hareketi, hasta, sahip, yaklaşan aşı, audit) tarayıcıda `from/to/q/page/limit/…` ile filtrelenir; dönem uçları (finans özeti, raporlar) her dönemde aynı ayı döner.
- **Tarih kaydırma:** veri yakalandığı günden bugüne **tam hafta** kaydırılır (hafta günleri, kapalı pazar korunur); geçmişte kalan "scheduled" randevu tamamlandı/gelmedi, gelecekteki "completed" planlandı olur. Gün brifingi ve yaklaşan aşıların gün sayısı bugüne göre yeniden hesaplanır.
- **Diğer kanallar:** SSE (`use-realtime`) kapalı; AI sohbet tek sabit yanıtı akıtır (`createUIMessageStreamResponse`); `/admin`, giriş/kayıt sayfaları `/dashboard`'a yönlenir; `/api` rewrite'ı yok; `frame-ancestors 'self' $SITE_ORIGIN`. Dikey host'tan gelir (ikinci adres `VET_HOST`); iframe içinde üçüncü taraf çerez engellenebildiği için çerez/sorgu ile seçilmedi.
- **Normal build'e girmez:** Turbopack dinamik `import()`'u ayıklamadığı için `next.config.ts` normal build'de `@/lib/showcase`'i `lib/showcase/disabled.ts`'e yönlendirir (`resolveAlias`); doğrulama: `.next/static`'te fixture JSON'u ve `no fixture` metni yok.

## K-048 Tanıtım sitesi (`apps/site`)

- Next.js statik çıktı (`output: "export"`, `out/`), panelle aynı tema token'ları (globals.css kopyası) ve Plus Jakarta Sans; düzen diocrm.com'dan esinli (ortada hero, kesik çizgili kenarlar, pencere çerçeveli ekran, kart ızgarası), metinler ve paketler satış sunumuyla aynı (Başlangıç / Klinik / Çok şubeli, fiyat yok, "Teklif alın").
- Önizleme: "Diş kliniği / Veteriner kliniği" anahtarı, vitrin (K-047) iframe'de 1440×900 çizilip kaba ölçeklenir; açılana kadar poster (`public/showcase-*.png`, vitrinin ekran görüntüsü). 768 px altında iframe yüklenmez, poster + "Tam ekran" bağlantısı.
- Bölümler (kullanıcı geri bildirimi, 2026-10-21): kaydırınca küçülüp yüzen header (aktif bölüm işaretli), hero'da marka rengine geçen arka plan, özelliklerde ekran görüntüsü yerine kodla çizilmiş küçük sahneler (asistan onayı, takvim, diş şeması, makbuz/taksit, WhatsApp hatırlatması, grafik; tema uyumlu, gerçek kişi yok) ve taralı yan boşluklar, kendiliğinden ilerleyen 4 adım + vitrinden alınmış ekran görüntüleri (`public/steps/`), marka renkli kapanış bandı, 4 sütunlu footer.
- Dikey teması: önizlemede "Veteriner kliniği" seçilince `<html data-vertical="vet">` ile bütün site panelin vet renklerine (yeşil, K-044 token'ları kopyalandı) ve pati logosuna/vet adına geçer; geçiş, tema değişimi gibi seçilen düğmeden yayılan daire (View Transitions, `revealFrom`). `?v=vet` bağlantısı sayfayı vet görünümüyle açar (vet kliniklerine gönderilecek link).
- Ayarlar build anında env'den (`site.config.ts`): `NEXT_PUBLIC_WHATSAPP`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_DEMO_URL`, `NEXT_PUBLIC_SHOWCASE_URL`, `NEXT_PUBLIC_SHOWCASE_VET_URL`, `NEXT_PUBLIC_VET_BRAND_NAME`. Site form, analitik, çerez kullanmaz.
- Güvenlik bölümünde yalnız bugün doğru olanlar (klinik izolasyonu, 2FA, rol yetkisi, işlem geçmişi); KVKK/barındırma iddiaları avukat ve AWS kurulumuna kadar yazılmadı.
- Ek bölüm (2026-10-21): **AI asistan sahnesi** özelliklerden sonra; 3 senaryo kendiliğinden yazılıp oynar (soru, onay kartı, "Onayla", sonuç), yalnız sohbet ekrandayken, azaltılmış harekette dolu hâliyle. Diş/Vet'e özel bölüm ve "eski sistemden geçiş" bölümü denendi, kullanıcı gereksiz buldu, kaldırıldı. Dikey seçimi ortak durumda (`components/vertical.tsx`: `useVertical`, `VerticalSwitch`). Müşteri yorumu, logo ve "N klinik" gibi sayılar pilot klinik gelene kadar konmaz.
- Destek ve bakım bölümü (2026-10-21, güvenlikten sonra, paketlerden önce): doğrudan destek (WhatsApp ve telefon), ücretsiz güncellemeler, otomatik yedek + haftalık geri yükleme testi, hata izleme, istekleri dinleme. Kullanıcı kararı: destek saati ve yanıt süresi yazılmaz (tek geliştirici, tutulamayacak söz verilmez). "Her gün yedek / haftalık geri yükleme testi" DR.md'deki kuruluma dayanır; yayından önce barındırma kararıyla (ACIK_SORULAR #13) doğrulanmalı. "Biz kimiz" ve sektör dışı işler (sigorta, inşaat CRM'i) bu siteye girmez; ayrı bir yazılım şirketi sitesinde anlatılacak.
- Vitrin adresi boş verilirse (`NEXT_PUBLIC_SHOWCASE_URL=""`) site iframe açmaz, "Tam ekran" bağlantısını göstermez, yalnız posteri gösterir. Vitrin herkese açık bir yerde yayında olmadıkça site böyle derlenir (Vercel yayını böyle).

## K-049 Tekrar hatırlatma (V2.1)

Veteriner geri bildirimi (2026-10-23): hatırlatma gönderilip gelmeyen kişi yeniden hatırlatılmalı. Kullanıcı kararları (tasarım turu): Aşılar'da "Tekrar hatırlat" sekmesi + satır rozeti; bekleme süresi dolmamış satırlar listede kalır, soluk ve en altta; 7 gün arayla en çok 2 kez; ayar ortak, bütün "geri gelmesi gereken" listelerde geçerli.

- **Kural tek yerde:** `@clinic/contracts` → `reminderState()` ve `reminderRule()`. Durumlar: `pending` (hiç hatırlatılmadı) · `reminded` (son mesajdan bu yana `repeatDays` geçmedi) · `remind_again` (geçti, sayı < `maxCount`) · `gave_up` (sayı ≥ `maxCount` ve süre geçti) · `scheduled` (ileri tarihli randevu var; yalnız aşı listesi bilir, diğer listeler randevulu kişiyi zaten listelemez). Sayılan mesajlar `prepared/queued/sent`; ilgili kayıt (aşı, randevu) üzerinden, kaydı olmayan listelerde (kontrol zamanı) mevcut tekrar penceresi içinde.
- **Ayar:** `clinics.settings.reminderRepeatDays` (1–60, varsayılan 7) ve `reminderMaxCount` (1–5, varsayılan 2), Klinik ayarları → Genel → "Tekrar hatırlatma". Migration yok (jsonb).
- **Uygulandığı listeler:** `REPEAT_AUDIENCES` = Gelmeyenler (`no_show`), Kontrol zamanı (`recall`), Aşı zamanı (`vaccines`). Diğer İletişim listeleri yalnız `pending/reminded` döner. Her satırda `reminderCount` + `reminderState`; "hepsini seç" `pending` ve `remind_again` satırlarını seçer.
- **Aşılar:** `GET /vaccinations/due?window=remind_again` ve `counts.remind_again`; kural SQL'de aynen tekrarlanır (sekme ve sıralama için), satır durumu yine `reminderState()` ile hesaplanır. Sıralama: `reminded` satırlar sona. Gösterge panelindeki aşı kartı tekrar sayısını gösterir.
- **Web:** ortak `components/messaging/reminder-badge.tsx` (telefonda yalnız ikon + numara, tam metin `title`'da; aşı tablosu 390 px'e sığsın diye).
- Otomatik gönderim yine F3 kuyruğunu bekler; kural, kuyruk gelince "kime tekrar gönderilecek" sorusunun cevabı olur.

## K-050 Aşı paketleri + ürün → uygulama eşlemesi (V5)

Veteriner geri bildirimi (2026-10-23): aşı paketi satılıyor, uygulamalar paketten düşüyor; ürün (Nobivac Tricat, Parol) bir uygulama türüne bağlı ve stoktan düşüyor. Kullanıcı kararları (tasarım turu, hepsi önerilen): pencerede önce ürün, "Yalnız tür seç" ile türe geçilir; aktif pakette aynı türün açık kalemi varsa "Paketten düş" kendiliğinden açık gelir, kapatılabilir; stok yetersizse uyarı verilir ama kaydedilir (stok eksiye düşer, K-031 ile aynı); paket hayvan kartı → Aşılar → "Paket sat"tan satılır.

- **Uygulama türü:** `vaccine_types.kind` (`vaccine` · `antiparasitic` · `medication` · `procedure`); tablo adı aynı kaldı. Varsayılanlarda iç/dış parazit `antiparasitic`, yeni kliniklere "Ağrı kesici" ve "Antibiyotik" (`medication`, takvimsiz, ücretsiz). Aşı karnesine ilaç ve işlemler yazılmaz. Mevcut kliniklerde parazitler migration'da güncellenir (FORCE RLS geçici kaldırılarak, HATALAR).
- **Ürün:** `inventory_items.vaccine_type_id` (yalnız vet formunda "Uygulama türü"), stok kategorisi `vaccine` ("Aşı", yalnız vet'te görünür). Girişte `lot_no` + `expires_on` (yalnız `in`; vet formunda). Ürün kartı son lotlu girişi `lastLot` olarak döner; pencere lot/SKT'yi buradan, üreticiyi aynı ürünün son uygulamasından doldurur.
- **Uygulama:** `vaccinations.inventory_item_id` + `expires_on`; ürünle kayıtta tür ürünün türü (yoksa ürün adıyla takvimsiz kayıt), stoktan `use` hareketi (`inventory_movements.vaccination_id`, varsayılan miktar 1). Kayıt silinince hareket FK cascade ile gider, stok geri gelir. FK'ler `inventory.ts` ↔ `veterinary.ts` birbirini import edemediği için migration'da elle yazıldı.
- **Paket şablonu:** `package_templates` (ad, türler, `catalog_id` zorunlu — fiyat hizmet kataloğundan) + `package_template_items` (tür, sıra, `offset_days`, `share` kuruş). Düzenleme bütün şablonu değiştirir (`PUT`); satılmış paketler kendi kalemlerini korur. "Payları liste fiyatına göre dağıt" türlerin bağlı hizmet fiyatlarını ağırlık alır.
- **Satış:** `patient_packages` (ad + fiyat kopyası, `started_on`, `status` active/completed/cancelled, `plan_item_id`) + `patient_package_items` (tür, `due_on` = başlangıç + gün, `share`, `vaccination_id`). Satış Hizmetler'e tek "yapıldı" kalemi yazar; şablon payları ağırlık sayılır, satışta `splitShares` ile fiyata tam bölünür (yuvarlama son kaleme).
- **Paketten düşme:** uygulama kaydedilince aynı türün ilk açık kalemi (en eski aktif paket, sıra) dolar, ayrı ücret yazılmaz, kayıtta "Paketten" rozeti. `fromPackage: false` normal ücretlendirir. Kalemler dolunca `completed`; dolduran kayıt silinirse kalem açılır, paket yeniden `active`.
- **İptal:** yapılanların payları toplamı kalır: satış kalemi iptal edilir, tutar > 0 ise "<ad> (iptal, yapılan kısım)" kalemi yazılır (yapılmış kalemin fiyatı K-024 gereği değişmez). Fazla ödeme hesapta alacak görünür. İptal edilen paketin açık kalemleri hatırlatılmaz.
- **Vade listesi:** `openDuesSql` (aşılar + İletişim "Aşı zamanı" ortak): aktif paketin her tür için ilk açık kalemi (`source: "package"`, `packageName`) + aşıların kendi sonraki tarihleri; aynı tür pakette açıkken aşının kendi tarihi listeye girmez (sahibe bir kez hatırlatılır). V2.1 tekrar kuralı paket satırlarına da işler (`related_id` = paket kalemi).
- **Yetki:** şablonlar `clinic.settings.manage`, satış/iptal `clinical.write`, okuma `clinical.read`; uçlar `@ForVertical("vet")`. Satılan paketler hasta verisi politikası + K-037 kapsamı; şablonlar tenant politikası.

## K-051 Veteriner muayene + reçete (V3a)

V3+ üç teslimde: **V3a muayene + reçete** → V3b tahliller → V3c görüntü geçmişi (kullanıcı kararı, 2026-10-23). V3a tasarım turunda önerilen seçeneklerin hepsi seçildi: SOAP + vitaller; muayene ücreti otomatik + kısa yollar; reçete stoktan seçilir ama düşmez.

- **Muayene (`clinical_visits`, migration `0021_vet_visits`):** `visited_at` (gelecek olamaz, 5 dk saat kayması tolere edilir), hekim (bakım ekibine trigger'la girer), vitaller (kilo kg 2 ondalık, ateş °C 1 ondalık 25–45, nabız, solunum, VKS 1–9), SOAP metinleri (şikayet/anamnez, bulgular, tanı, tedavi planı). Hasta verisi politikası + K-037 kapsamı. Kilo grafiği ayrı tablo değil, muayenelerin kilosundan çizilir.
- **Ücret:** yeni muayenede `charge` (varsayılan açık) kliniğin muayene hizmetini Hizmetler'e "yapıldı" yazar (`ClinicalService.addServiceIn`, aşıdaki gibi). Hizmet `clinics.settings.examCatalogId`: tanımsızsa katalogdaki "Muayene", `null` ise ücret yazılmaz; pasif/eksik hizmet sessizce ücretsiz geçer. Ayar Klinik ayarları → Hizmet kataloğu → "Muayene ücreti". Muayene silinince ücret kalemi iptal edilir.
- **Bağlantılar:** `prescriptions.visit_id` ve `vaccinations.visit_id` (FK, muayene silinince `set null`: reçete ve uygulamalar hayvanın kaydında kalır). Muayene kartından Reçete yaz, Uygulama yap (`visitId` ile), Hizmet ekle (Hizmetler sekmesine geçer; hizmet kalemi muayeneye bağlanmaz — `treatment_plan_items` başka modülün tablosu), Kontrol randevusu (randevu penceresi hasta + hekimle açılır).
- **Reçete (`prescriptions`):** `issued_on`, hekim, not; kalemler tek `jsonb` dizi (1–30; ad, isteğe bağlı `inventoryItemId`, doz, sıklık, süre, kullanım notu) — hep birlikte düzenlenir. Ad stok ürünlerinden (ilaç/aşı kategorisi) önerilir ama reçete stoktan düşmez; klinikte verilen ilaç "Uygulama yap" ile düşer (K-050).
- **Tanı önerisi:** `GET /visit-diagnoses` kliniğin en çok yazılan 50 tanısı (RLS kapsamında), formda `datalist`. Tanı kodu listesi (VeNom vb.) yok.
- **Baskı:** `/print/patients/:id?doc=visit&record=…` (muayene raporu: kimlik, vitaller, SOAP, reçeteler, uygulamalar, imza) ve `doc=prescription&record=…` (A5 `@page`, Rp/, kilo, imza). Export türleri `visit_record`, `prescription`; audit meta'sında `recordId`.
- **Web:** hayvan kartında "Muayeneler" sekmesi (kilo + değişim, 2+ ölçümde grafik; muayene kartları açılır-kapanır, ilki açık), Bilgiler'de "Muayeneler" özet kartı. API uçları `@ForVertical("vet")`: `/patients/:id/visits`, `/visits/:id`, `/patients/:id/prescriptions`, `/prescriptions/:id`, `/visit-diagnoses`; okuma `clinical.read`, yazma `clinical.write`.

## K-052 Veteriner tahlil sonuçları + AI ile belge okuma (V3b)

Tasarım turunda (2026-10-24) önerilenler seçildi: hazır paneller + klinik düzenler, tarih sütunlu karşılaştırma tablosu, panele bağlı hizmet ücreti (formda kapatılır). Belge sorusunda kullanıcı "kimse elle tek tek değer girmez" dedi → **yüklenen PDF/fotoğrafı AI okur**, değerler forma dolar, hekim kontrol edip kaydeder.

- **Paneller (`lab_panels`, migration `0022_vet_labs`, tenant politikası):** ad, türler (boş = hepsi), bağlı hizmet (`catalog_id`), `params jsonb` [kod, ad, birim, alt, üst] (1–100), aktif, sıra. Varsayılanlar `DEFAULT_LAB_PANELS` (hemogram + biyokimya kedi/köpek ayrı, idrar ortak; yaygın yetişkin aralıkları) ilk kullanımda kopyalanır, katalogdaki "Hemogram", "Biyokimya paneli", "İdrar tahlili"ne ada göre bağlanır. Klinik ayarları → Tahliller'den düzenlenir; panel bütün olarak yazılır (`PUT`), silinince sonuçlar adlarıyla kalır (`panel_id` set null).
- **Sonuç (`lab_results`, hasta verisi + K-037):** `taken_on` (bugünden ileri olamaz), panel adı kopyası, laboratuvar adı (boş = klinik içi), `values jsonb` (kod, ad, birim, referans **sonuca kopyalanır**: panel sonradan değişse de geçmiş aralıklar değişmez; sayı ya da "Negatif" gibi yazı), `visit_id` (set null), `file_id` → `patient_files` (`kind = lab`, set null), not, hekim (bakım ekibine trigger'la girer). Aralık dışı işareti (`labFlag`) saklanmaz, değer + aralıktan hesaplanır. Ücret: `charge` (varsayılan açık) panelin hizmetini Hizmetler'e "yapıldı" yazar (`addServiceIn`); panelsiz ya da hizmetsizse ücret yok; sonuç silinince kalem iptal edilir, belge Dosyalar'da kalır.
- **AI okuma (`POST /patients/:id/lab-results/extract { fileId }`):** belge önce mevcut dosya akışıyla yüklenir; sunucu depodan okur (en çok 10 MB; PDF, JPEG, PNG, WebP — HEIC değil), `AssistantService.readLabDocument` belgeyi + hayvanın türüne uyan panellerin ad/kodlarını `ASSISTANT_MODEL`'e gönderir (yapılandırılmış çıktı, `store: false`). `matchReading` bilinen kodu panelin adına çevirir; belgede aralık yazıyorsa o, yoksa panelinki; değersiz/tekrarlanan satırlar atılır; tarih bugünden ilerideyse yok sayılır. **Hiçbir şey kaydedilmez.** Klinik AI ayarı + platform modülü + aylık kota (K-029) asistanla ortak; kapalıysa belge yalnız eklenir, değerler elle girilir. Ölçüm (2026-10-24, sahte 1 sayfalık PDF, gpt-5.4-nano): 1.066 giriş + 586 çıktı token, ~7 sn, belge başına ~0,001 $.
- **Web:** hayvan kartında "Tahliller" sekmesi (panel başına tablo, sütunlar tarih — en yeni solda, ▲/▼ kırmızı; satırdan trend grafiği, gölgeli alan referans; sütun menüsünde belge/yazdır/düzenle/sil), Bilgiler'de özet kartı (son tahlil + aralık dışı sayısı), muayene kartında "Tahlil ekle" kısa yolu ve bağlı tahliller. Baskı `/print/patients/:id?doc=lab&record=…` (önceki iki sonuçla karşılaştırmalı), export türü `lab_result`. Uçlar `@ForVertical("vet")`; okuma `clinical.read`, yazma ve okutma `clinical.write`, paneller `clinic.settings.manage`.

## K-053 Kullanım kolaylığı turu (UX/mantık incelemesi, 2026-10-24)

Kullanıcı isteği: "müşterinin kolayca kullanabilmesi çok önemli". Lokal panel diş (vitrin verisi) + vet hesaplarıyla masaüstü ve 390 px'te gezildi, kod okundu. Kullanıcı önerilen seçeneklerin hepsini seçti; **hepsi diş ve vet için birlikte** yapılacak. Henüz kod yazılmadı.

- **Randevu akışı:** yeni durum `arrived` ("Geldi", resepsiyon tek tıkla; migration ile enum/check genişler, expand). `BLOCKING`'e girer; "bugünkü/ileri randevu var mı" sorguları `scheduled`'ı `arrived` ile birlikte saymalı (notifications, messaging, clinical `unscheduled`, vaccinations). Gösterge panelinde **"Açık kalan randevular"** kartı: geçmişte `scheduled`/`arrived` kalanlar için [Geldi] (= `completed`) / [Gelmedi] (= `no_show`) tek tık. Randevu panelinde (sheet) "Tedavi gir" (diş: Tedavi sekmesi, vet: Muayeneler) ve "Tahsilat al" (PaymentDialog) kısa yolları. Otomatik "gelmedi" yok.
- **Hasta/hayvan kartı başlığı:** [Randevu ver] [Tahsilat al] [Düzenle] [⋯ → Dışa aktar, Sil]. Randevular sekmesi boşken "Randevu ver" butonu. (`patient-detail.tsx`, `vet/animal-detail.tsx`, `patient-appointments.tsx`; `BookAppointmentDialog` mevcut.)
- **Hızlı arama:** üst çubukta (`site-header`) her sayfada arama + Ctrl/Cmd+K: ad, telefon, dosya no (vet'te sahip ve hayvan adı); sonuçtan karta, randevuya, tahsilata.
- **Mantık düzeltmeleri:** (a) aynı hastanın çakışan randevusu `APPOINTMENT_OVERLAP`'e `patient: true` olarak girer (diğerleri gibi "yine de kaydet" ile geçilir; `assertFree`/`findClashes`); (b) İletişim "Yarınki randevular" → **sonraki iş günü** (şube `working_hours`'a göre; Cumartesi → Pazartesi), etiket buna göre; (c) geçmiş tarihli tahsilat klinik saat dilimiyle (`payment-dialogs.tsx` `new Date(day T12:00)` tarayıcı TZ'si kullanıyor, K-038).
- **Randevu penceresi:** seçili hekim/ünite için ilk boş saatler çip olarak (`assistant/slots.ts` mantığı yeniden kullanılır); hekim varsayılanı giriş yapan hekim ya da verilen `doctorId` (planın hekimi).
- **İlk kurulum + panel:** kayıtta otomatik "Ünite 1" (yeni klinikte takvim "önce ünit ekleyin" diye kilitli kalıyordu); gösterge panelinde Ekip/Şube kartları yerine günlük iş kartları (ör. bugünkü tahsilat, açık kalan randevu, bekleyen tedavi / vet'te yaklaşan aşı — izinlere göre); yeni hasta formu kısa (ad, soyad, telefon + "Diğer bilgiler" açılır), Kaydet her zaman görünür (yapışkan alt bant).
- **Mobil + vet dili:** telefonda takvim gün görünümüyle açılır; vet'te "ünit (koltuk)" kalkar, panel/brifing/son eklenenlerde hayvan adı + tür + sahip gösterilir (bugün "Benekli Patiler Sokak Hayvanları Derneği" gibi ad + sahip soyadı birleşiyor).
- Bilinen ve kapsam dışı: mesajların WhatsApp'ta tek tek gönderilmesi (F3).
- **Hızlı arama ve ⌘K (uygulama, 2026-10-24):** ⌘K / Ctrl+K artık asistanı değil hızlı aramayı açar (K-028'deki kısayol buraya geçti); asistan arama penceresinin son satırında: "Asistana sor: «yazılan»" yazılanı taslak olarak asistana koyar (gönderilmez), boşken "Asistanı aç". Sağ alttaki asistan düğmesi aynen duruyor. Arama `GET /patients?q=`: 1–12 haneli sayı ad/telefonla birlikte dosya no'yu da arar, `#12` yalnız dosya no.
- **Uygulama notları (2026-10-24):** "Geldi" iki yerde iki anlamda: brifingde/randevu panelinde `arrived` (hasta bekliyor), "Açık kalan randevular" kartında `completed` (geçmiş gün kapatılıyor). Kart bugünkü randevuları göstermez (onlar brifingde), 60 güne kadar geriye bakar. Brifing "Geldi"den sonra yeniden çekilmez, satır yerinde güncellenir — her brifing yüklemesi anamnez görüntüleme kaydı yazar (KVKK). Şube saati hiç girilmemişse varsayılan Pzt–Cmt 09–18 (`assistant/slots.ts`); Cumartesi günü "sonraki iş günü" Pazartesi.
- **Randevu penceresi (uygulama, 2026-10-24):** boş saat hesabı (`freeStarts`/`openRanges`/`nextOpenDay`) `@clinic/contracts`'a taşındı; API (asistan, İletişim) ve web aynı kodu kullanır. Pencere o günün dolu saatlerini hasta verisi olmadan `GET /appointments/busy`'den alır (K-037; kendi hastasını gören hekim de doğru boşluğu görür); seçili ünitin veya seçili hekimin dolu olduğu aralıklar düşülür, ilk 8 saat çip olarak, seçili saat doluysa "Seçili saat dolu". Saati tahmin olan açılışlar (hasta kartı/arama "Randevu ver", takvim "Yeni randevu") kullanıcı saat seçene kadar ilk boş saati gösterir; takvimde boş hücreye tıklamak tıklanan saati korur. Varsayılan gün: şube hâlâ açıksa bugün (en erken şimdi + 30 dk), değilse sonraki açık gün. Hekim varsayılanı: verilen `doctorId` (plan hekimi / takvim hekim filtresi), yoksa giriş yapan `doctor` rolündeki üye.
- **İlk kurulum + panel + kısa form (uygulama, 2026-10-24):** kayıtta "Merkez" şubesine bir ünit açılır (diş "Ünit 1", vet "Muayene 1"); kurulum listesinden "ünit ekleyin" adımı kalktı. Gösterge panelinde Ekip/Şube/Toplam hasta kartları yerine başlığın hemen altında günlük kartlar, izne göre: Bugünkü tahsilat (`finance.read`, bugünkü `/payments` toplamı, iade düşülür), Alacak (`/finance/debtors` toplamı, gecikmiş taksitli hasta sayısı), diş: Randevusuz tedavi (`/treatment-plans/unscheduled`), vet: Bu hafta aşı (bu hafta + gecikmiş), Yeni hasta (30 gün). Yeni uç yok; vitrin mevcut yakalanan verilerle çalışır. Telefonda kartlar 2 sütun. Yeni hasta (diş) formunda yalnız ad, soyad, telefon + KVKK/pazarlama onayları görünür; vet'te sahip + hayvan adı/türü. Gerisi "Diğer bilgiler" altında (kapalıyken de bağlı; içindeki alanda hata varsa kendiliğinden açılır). Hasta/hayvan/sahip formlarında Kaydet/Vazgeç kaydırılan pencerenin altına yapışık (`FormActions`). Selamlamada "Dr." gibi unvan ad sayılmaz.
- **Mobil + vet dili (uygulama, 2026-10-24):** takvim `view` parametresi yoksa telefonda (< 768 px) gün, masaüstünde hafta görünümüyle açılır; seçilen görünüm URL'de kalır. Vet'te takvim sütunu "Oda" (`useUnitTerm`: diş "Ünit/Üniteler", vet "Oda/Odalar"; randevu penceresi, takvim, şubeler sayfası ve menü başlığı "Şubeler ve odalar", randevu raporu); koltuk simgesi yerine kapı; "İşlem" örneği "Muayene, aşı, kısırlaştırma". Randevu satırları (`GET /appointments`, `/appointments/open`, brifing) vet'te `animal: { species }` + `owner: { kind, firstName, lastName }` taşır (dişte `null`); arayüz "Pamuk (Kedi) — Ahmet Yılmaz" yazar (`patientLabel`/`appointmentLabel`, `lib/vet.ts`). Bu alanlar `patient` nesnesinin **dışında** tutulur: asistan araçları `patient`'ı modele olduğu gibi verdiği için sahip adı modele gitmez. Brifingde asistana giden taslak metin eski adı kullanır (hasta adla bulunur). Vitrin eski yakalamalarda alanları hasta listesinden doldurur.
