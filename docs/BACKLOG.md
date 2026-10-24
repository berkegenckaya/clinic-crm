# Backlog

Durum: ✅ bitti · 🔄 sürüyor · ⏳ sırada · 💤 sonra. Tam faz planı: `~/.claude/plans/vivid-twirling-tarjan.md` (özeti aşağıda).

## F0 — Temel + DevOps

- ✅ Monorepo, lint/format/typecheck, lokal compose
- ✅ DB şema v1 + RLS + 3 rol + audit (append-only, partition)
- ✅ Auth (cookie JWT, refresh rotasyonu, CSRF, TOTP, kilit, sıfırlama, doğrulama)
- ✅ Tenancy: klinik/şube/ünit/üye/davet/destek erişimi; izin matrisi
- ✅ Hastalar iskeleti (F1 temeli)
- ✅ Platform admin (ayrı realm, askıya alma, destek erişimi)
- ✅ Swagger/OpenAPI (zod'dan), CI'da drift kontrolü
- ✅ Sentry (PII kapalı), SafeExceptionFilter
- ✅ Dockerfile (trixie, npm'siz, RDS CA), Trivy
- ✅ Kamal, Terraform, GitHub Actions, restore drill
- ✅ Klinik paneli (K-018): gösterge paneli, hastalar (liste/kart/düzenle/sil), ekip + davet, şube/ünit, klinik ayarları + destek erişimi + kayıt geçmişi, güvenlik (2FA)
- ✅ Super Admin paneli (K-033): `/admin` — genel bakış, klinikler (detay, deneme uzat, askıya al), destek erişimi (salt okuma), kayıt izi
- ✅ Super Admin operasyonları (K-034): modül kapatma, klinik başına AI kotası + aylık ek, etiket + iç notlar, kullanıcı desteği (şifre sıfırlama, kilit, 2FA, oturum, sahiplik devri), duyurular, başlangıç hunisi + takılan klinikler, sistem sağlığı
- 💤 Super Admin: platform ekibi yönetimi (ekle/pasifleştir/rol), abonelik/faturalama (F6), kimliğe bürünme, KVKK veri dışa aktarma/hesap kapatma, 5xx sayacını Valkey'e taşıma (çok örnek)
- ✅ Canlıya hazırlık (K-042): web imajı + Kamal servisi, staging'siz akış, RDS snapshot, `pnpm prod:local`, web Sentry, IP/migration düzeltmeleri
- ⏳ İlk AWS kurulumu + ilk deploy — ilk pilot klinik gelince (alan adı, ayrı AWS hesabı)
- ✅ Kurulum kontrol listesi (gösterge panelinde)

## Teknik borç / iyileştirme

- ✅ Demo sunucusu (K-043): `infra/scripts/demo-server.sh` (Oracle Always Free + Cloudflare Tunnel), `DEMO_MODE` 2FA'sız giriş
- ✅ Numaralı sayfalama: ortak `ListPager` (1 2 3 … 11), Hastalar sunucu tarafı (`?page=` + `total`, adreste `?sayfa=`), Tedaviler 25 hasta/sayfa; `pnpm local:demo-data` demo klinik verisi
- ✅ Amazon SES ile e-posta gönderimi (K-040); kalan: sandbox çıkışı, bounce/complaint configuration set
- 💤 `ensure_audit_partitions()` aylık çağrısı (worker, F3). Şu an 2027-01 sonrasına DEFAULT partition yazılır, veri kaybı yok.
- 💤 Throttler ve oturum/üyelik önbelleği Valkey'e (ikinci API instance'ından önce)
- ✅ Doctor `own` hasta kapsamı (K-037)
- 💤 Şube kapsamı (membership.branch_ids) — randevu/kasa ile (F1/F2)
- 💤 TOTP kod tekrar kullanımını engelle (son kullanılan adım)
- 💤 TC/TOTP anahtarlarını KMS'e taşı, anahtar rotasyonu prosedürü
- 💤 OTel → Grafana Cloud (metrik panosu), harici uptime monitörü (Better Stack/UptimeRobot)
- 💤 Production imajından TypeScript'i çıkar (bir peer bağımlılığı çekiyor, 23 MB)
- 💤 GitHub Actions'ı commit SHA'larına sabitle
- 💤 API yanıt şemalarını OpenAPI'ye ekle (şu an istek + hata kodları)
- 💤 S3 dosyaları için ikinci bölge replikasyonu (şu an versioning)

## F1 — Klinik çekirdek

- ✅ Randevu takvimi (K-019): gün/hafta, ünit sütunları, sürükle-bırak, çakışma uyarısı
- ✅ Randevu (K-038): süre sürükleme, canlı güncelleme (SSE + Valkey pub/sub), klinik saat dilimi (ayarlardan seçilir)
- ✅ Hekim "yalnız kendi hastaları" kapsamı (K-037): RLS restrictive politikalar, takvimde "Dolu" blokları
- 💤 Canlı güncellemeyi bildirimler ve tedavi listelerine yaymak; finans/kasa günlerini klinik saat dilimine taşımak
- ✅ Tedaviler sayfası: klinik geneli bekleyen/teklif/yapılan tedaviler (şimdilik ilk 500 kayıt, sayfalama yok)
- ✅ Odontogram + tedavi planı (K-020): anatomik FDI şema, yüzey seçimi, bulgular, çoklu plan + onay, tedavi kataloğu ayarı
- ✅ Tedavi kullanım turu: bugün yapıldı, otomatik şema güncelleme, hızlı ekle, tedavi geçmişi, Tedaviler'de satır işlemleri + yan panel, plan hekimi düzenleme
- ✅ Odontogram devamı (K-039): bulgu düzenleme, diş aralığı seçimi (köprü), plan durum adları "Teklif / Kabul etti / Kabul etmedi", "kabul edildi, randevusu yok" listesi + randevu ver (plan yazdırma + imza K-022'de vardı)
- ✅ Anamnez (K-021): standart form, sürümler, kritik uyarı rozetleri
- ✅ Dışa aktarma (K-022): teklif / tedavi geçmişi / hasta dosyası yazdırma sayfaları (PDF), Tedaviler/Hastalar/Randevular CSV, audit
- ✅ Hasta kartı "Bilgiler" özeti (anamnez, tedavi, randevu kartları); Tedaviler sayfası hastaya göre gruplu + filtreler (K-023)
- ✅ README + `pnpm local:setup` (lokal deneme kurulumu)
- ✅ Dosya/röntgen (K-035): hasta kartında Dosyalar sekmesi, S3 presigned (lokalde disk), önizleme, görüntüleyici
- ✅ Rakipten içe aktarma (K-036): hasta + randevu, Excel/CSV, sütun eşleştirme, kontrol (dry run), tekrar etmez
- 💤 Dosya: DICOM görüntüleme, odontogramda dişe tıklayınca dosyaları, sunucuda küçük resim, klinik başına depolama kotası
- 💤 İçe aktarma: tedavi geçmişi ve bakiye aktarımı, eski `.xls`
- 💤 Tedaviler: sunucu tarafı arama/sayfalama (şu an en çok 500 kalem istemcide filtrelenir); sunucuda PDF + e-posta/WhatsApp ile teklif gönderme (F3); klinik logosu PDF başlığında
- ✅ Panel kabuğu Suspense içinde (`app/(panel)/layout.tsx`): Next 16 "usePathname() outside of Suspense" uyarısı giderildi

Randevu takvimi (hekim/ünit, sürükle-bırak, EXCLUDE çakışma koruması, realtime SSE), FDI odontogram + tedavi geçmişi + plan, dosya/röntgen (S3 presigned), rakipten içe aktarma (hasta + randevu), hasta kartı + anamnez.

## F2 — Finans (K-024)

- ✅ Hasta hesabı (borç = yapılan net tutar), tahsilat/iade, iptal (silinmez), makbuz + ekstre yazdırma
- ✅ Kalem ve plan indirimi; taksit planı (vade, gecikme); giderler; kasa (gün sonu); borçlular; hekim hakedişi
- ✅ Uzun listelerde sayfalama (`components/list-pager.tsx`): işlem geçmişi, hesap hareketleri, finans listeleri
- 💤 Fatura / e-Arşiv entegrasyonu (makbuz mali belge değil)
- 💤 Döviz (sağlık turizmi), kasa kapanışı/sayım farkı kaydı, şube bazında kasa
- 💤 Hakediş: tahsil edilen oranında hesap seçeneği, lab gideri düşme
- ✅ Bildirimler (K-025): zil, `/notifications`, gösterge paneli kartı; Finans → Taksitler
- ✅ AI asistan (K-026): sağ alt widget + `/assistant`, salt okuma araçları, kart cevaplar, klinik ayarıyla açılır
- ✅ AI asistan: sayfa bağlamı, kart işlemleri, onaylı randevu/tahsilat, öneri çipleri
- ✅ AI asistanla günlük işlemler (K-027): tek onaylı `runActions` (hasta, randevu taşı/iptal/durum, bulgu, plan, tedavi, indirim, anamnez, tahsilat/iade/iptal, taksit, gider, bildirim), toplu onay kartı, yeni okuma araçları, `openPage`
- ✅ AI maliyet (K-029): önbellek dostu istem, kullanım sayacı + aylık sınır, hafif model, model karşılaştırması
- 💤 AI: kullanım sayacını Postgres'e taşıma (fatura/rapor için), plan bazında farklı sınır
- ✅ AI proaktif (K-028): ⌘K, gösterge panelinde günün brifingi (uyarı/borç/bekleyen tedavi + asistana taslak), hasta kartında AI özet
- AI: sesli komut/dikte kullanıcı kararıyla iptal (2026-10-19). Diğer AI fikirleri (soru sorarak rapor, boşluk doldurma, tahsilat metni, belgeden hasta) şimdilik beklemede (kullanıcı kararı 2026-10-19)
- 💤 Bildirim: anlık iletim (SSE), e-posta/SMS kanalı (F3), kullanıcı bazında tür tercihleri, kritik stok ve online randevu türleri
- 💤 Taksit hatırlatma SMS'i (F3)
- ✅ SMS sağlayıcı hazırlığı (K-041): kliniğin Netgsm hesabı, test SMS'i, İletişim'den doğrudan SMS gönderimi
- 💤 SMS: kuyruk + yeniden deneme (BullMQ, F3), teslim raporu, otomatik zamanlanmış hatırlatmalar; WhatsApp Business API (ACIK_SORULAR #11)
- 💤 Diğer uzun listelere sayfalama (hastalar listesi zaten imleçli; Tedaviler gruplu liste)
- ✅ Raporlar (K-030): Genel, Hekimler, Tedaviler, Randevular, Hastalar; Excel; AI `clinicReport`
- ✅ Stok (K-031): malzemeler, hareketler (giriş/çıkış/sayım, alımda gider), tedavi malzemeleri ile otomatik düşüm, kritik stok bildirimi, AI `listStock` + `stock.move`
- ✅ İletişim (K-032): hatırlatma listeleri, şablonlar, gönderilenler; manuel WhatsApp/SMS
- 💤 Stok: şube seçimi (tedavi düşümü şimdilik ilk şube), son kullanma tarihi/lot, tedarikçi siparişi
- 💤 İletişim: SMS/WhatsApp Business sağlayıcısı + otomatik gönderim, İYS kontrolü, hasta kartında mesaj geçmişi

## F3 — İletişim · F3.5 — USS/e-Nabız · F4 — Lab/onay/rapor · F5 — Web sitesi · F6 — Kurumsal + SaaS → pilot

Ayrıntı plan dosyasında.

## Kullanım kolaylığı turu (K-053) — sıradaki iş, diş + vet birlikte

- ✅ Randevu: `arrived` ("Geldi") durumu + migration `0023_appointment_arrived`, brifingde tek tık "Geldi", panelde "Açık kalan randevular" kartı (dünden eskiler; Geldi/Gelmedi tek tık, `GET /appointments/open`), randevu panelinde "Tedavi gir"/"Muayene gir" + "Tahsilat al"
- ✅ Hasta/hayvan kartı başlığı: Randevu ver + Tahsilat al öne, Dışa aktar/Sil "⋯" menüsüne (ortak `components/patient-actions.tsx`; telefonda Düzenle yalnız ikon); boş Randevular sekmesinde "Randevu ver"
- ✅ Üst çubukta hızlı arama + Ctrl/Cmd+K (`components/panel/quick-search.tsx`): ad, telefon, dosya no (`#12` yalnız dosya no), vet'te sahip; Enter karta, satırda Randevu ver / Tahsilat al; son satır "Asistana sor"
- ✅ Mantık: aynı hasta çakışma uyarısı (`patient: true`), İletişim "Sonraki iş günü" (şube çalışma saatlerine göre; yanıtta `day`)
- ✅ Mantık: tahsilat tarihi ve ilk taksit günü klinik saat dilimiyle (`payment-dialogs.tsx`, `wallNow`/`instant`)
- ✅ Randevu penceresinde boş saat çipleri (seçili ünit + hekim, `/appointments/busy`) + hekim varsayılanı (giriş yapan hekim); "Randevu ver"/"Yeni randevu" ilk boş saati kendisi seçer, akşam/kapalı günde sonraki açık güne geçer
- ✅ Kayıtta otomatik ünit (diş "Ünit 1", vet "Muayene 1"); panelde günlük iş kartları (Bugünkü tahsilat, Alacak, Randevusuz tedavi / Bu hafta aşı, Yeni hasta); kısa yeni hasta/hayvan formu ("Diğer bilgiler" açılır) + yapışkan Kaydet bandı
- 💤 Şube çalışma saatleri ekranı ertelendi (2026-10-24, kullanıcı: "standart kalsın"): herkes varsayılan Pzt–Cmt 09–18 ile çalışır; Pazar açık / akşamcı bir klinik çıkarsa yapılır. Not: rapordaki ünit doluluk oranı saat girilmeyince boş kalıyor (varsayılanı kullanmıyor)
- ✅ Mobilde takvim gün görünümü; vet dili ("koltuk" yok, hayvan + tür + sahip)

## Tanıtım sitesi + vitrin (K-047, K-048)

- ✅ Vitrin modu: `apps/web` `build:showcase` — API'siz, salt okunur panel, iki sahte klinikten yakalanmış yanıtlar (`pnpm showcase:seed` → `pnpm showcase:capture`), tarih kaydırma, normal build'e girmez.
- ✅ `apps/site`: statik tanıtım sayfası, hero altında diş/vet anahtarlı gömülü vitrin, özellikler, 4 adım, güvenlik, fiyatsız paketler, SSS.
- ✅ Site ek bölümü: kendiliğinden oynayan AI asistan sahnesi (Diş/Vet ve Geçiş bölümleri denendi, kaldırıldı).
- ✅ Site: destek ve bakım bölümü.
- 💤 Ayrı yazılım şirketi (ajans) sitesi: sektöre özel CRM/yazılım hizmeti, Clinic CRM referans olarak; ad ve alan adı kullanıcıdan.
- 💤 Site için sonra: çıktılar vitrini (teklif/makbuz/aşı karnesi), telefon görünümü, "Yakında" yol haritası; pilot klinikten sonra gerçek müşteri alıntısı.
- ⏳ Yayın: alan adı/iletişim bilgileri ve yasal metinler (ACIK_SORULAR #15–17), sonra iki proje (site + vitrin, vet için ikinci host `VET_HOST`) — yayın kullanıcı onayıyla.
- 💤 Sonra: poster görsellerini build'de otomatik üretmek, sitede özellik kartlarına küçük ekran kesitleri.

## Veteriner dikeyi (K-044) — plan: `~/.claude/plans/veteriner-eklentilerini-planlayal-m-bunu-snoopy-moonbeam.md`

- ✅ **V0 Temel:** `clinics.vertical` + değişmezlik, `@ForVertical` guard, `/auth/me` vertical, kayıtta dikey + vet kataloğu, asistan filtresi, host'a göre marka ve teal tema, dikeye göre menü ve hasta kartı sekmeleri
- ✅ **V1 Sahip–hayvan (K-045):** `clients`, `animal_profiles`, `patients.client_id` (sahip soyadı/telefonu kopya), Sahipler sayfaları, yeni hasta penceresi (sahip + hayvan), hasta seçici, sahibin birleşik hesabı, Hizmetler sekmesi (hızlı ekle + teklif). Açık kalanlar: sahip kartında işlem geçmişi (audit uç noktası yalnız hasta filtresi biliyor), tahsilatın hayvanlara otomatik dağıtımı, hatırlatma metinlerinde hayvan yerine sahibe hitap (V2 ile)
- ✅ **V2 Aşılar (K-046):** `vaccine_types`, `vaccinations`, `/vaccinations/due`, `vaccine_due` hatırlatması, aşı karnesi baskısı, panel kartı, Klinik ayarları → Aşılar. Açık kalanlar: vet'te ticari ileti izni hâlâ hayvanın `patients` satırında (sahibe taşınmalı), asistanda aşı araçları (V4), otomatik gönderim (F3 kuyruk)
- **Veteriner geri bildirimi (2026-10-23)** — plan: `~/.claude/plans/veteriner-k-s-mlar-i-in-yeni-greedy-moth.md`. Sıra: V2.1 → V5 → V3+ → V6 → V7 → V4. Her faz öncesi tasarım turu.
- ✅ **V2.1 Tekrar hatırlatma (K-049):** hatırlatılıp gelmeyen 7 gün sonra "Tekrar hatırlat"a düşer, en çok 2 kez, sonra "dönüş yok" (ayar: Klinik ayarları → Genel); aşılar + İletişim Gelmeyenler/Kontrol zamanı; migration yok
- ✅ **V5 Aşı paketleri + ürün eşleme (K-050):** uygulama türü (aşı/parazit/ilaç/işlem), stok ürününe tür (Nobivac → karma), "Uygulama yap" önce ürün sorar, stoktan düşer (yetersizse uyarı), girişte lot + SKT; Klinik ayarları → Aşılar → Paketler (şablon, gün, pay), hayvan kartında "Paket sat" + paket kartı, uygulama açık kaleme bağlanır ("Paketten düş", ayrı ücret yok), açık kalemler aşı/İletişim vade listesinde, iptalde yapılanların payı kalır; migration `0020_vet_packages`
- ✅ **V3a Muayene + reçete (K-051):** "Muayeneler" sekmesi (SOAP + vitaller, kilo grafiği), muayene ücreti otomatik (ayar: Hizmet kataloğu → Muayene ücreti), muayeneden reçete / uygulama / hizmet / kontrol randevusu, reçete (stoktan önerilir, düşmez), muayene raporu + A5 reçete baskısı; migration `0021_vet_visits`
- ✅ **V3b Tahliller (K-052):** Klinik ayarları → Tahliller (hazır kedi/köpek panelleri, aralıklar düzenlenir, bağlı hizmet), hayvan kartında "Tahliller" sekmesi (tarih sütunlu karşılaştırma, ▲/▼, trend grafiği), **PDF/fotoğraf yüklenince AI değerleri forma doldurur** (kaydetmeden önce hekim kontrol eder), panel ücreti otomatik, muayeneden kısa yol, karşılaştırmalı baskı; migration `0022_vet_labs`
- 💤 **V3c görüntü geçmişi** (öncesi kısa tasarım turu): dosya türleri röntgen/ultrason/fotoğraf, görüntü zaman çizelgesi + yan yana karşılaştırma, DICOM yükleme + küçük resim
- 💤 **V6 Yatış / kafes:** `kennels`, `hospitalizations` (kafes başına tek aktif), tedavi çizelgesi (`hospitalization_orders` → saatli `hospitalization_doses`, yapıldı → stok), vitaller ve notlar, takvim günü × yatış ücreti (giriş ve çıkış günü dahil), sahibe `hospital_update` mesajı, kafes panosu (SSE), geciken doz bildirimi, taburcu baskısı
- 💤 **V7 AI klinik destek:** ırk yatkınlıkları (yalnız tür + ırk modele gider, platform önbelleği), tahlil yorumu (olası tanılar + ek test önerisi, PII yok, kaydedilmez), asistan araçları `labResults`, `breedRisks`; KVKK + HUKUK notu
- 💤 **V4 Demo + cila:** vet demo verisi (paket, yatış, tahlil dahil), asistan sistem metni, Super Admin'de dikey sütunu ve filtresi, rapor terimleri
- 💤 Sonra: **sahip portalı** (mobil uyumlu web: aşı karnesi, paket, tahlil/rapor, yatış durumu, randevu; içinde sahiplere AI sohbet; telefon + OTP), **ilaç SKT takibi** (SKT'si yaklaşanlar, FEFO, lot tablosu), **röntgen cihazı entegrasyonu** (klasör ajanı / DICOM alıcısı, tam DICOM görüntüleyici), pet shop satışı, pansiyon, vet içe aktarma, HAYBİS, dişte veli/ödeyen için `clients`
