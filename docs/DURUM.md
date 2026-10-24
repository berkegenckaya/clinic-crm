# Durum

_Son güncelleme: 2026-10-24_

## Nerede kaldık

**2026-10-24 (gece, 8) — Doluluk oranı standart saatlerle, commit edilmedi.** Saat girilmemiş şubede rapordaki ünit doluluk oranı artık Pzt–Cmt 09–18 üzerinden hesaplanıyor (`openMinutes` → `openRanges`, birim testi eklendi). lint/typecheck/test ve 151 entegrasyon testi temiz, openapi değişmedi. **Sıradaki:** commit (kullanıcı isterse), BACKLOG'dan kullanıcı seçecek.

**2026-10-24 (gece, 7) — Commit edildi.** V5 aşı paketleri, V3a muayene + reçete, V3b tahliller ve K-053 kullanım kolaylığı işleri tek commit'te. Şube çalışma saatleri ekranı ertelendi, kullanıcı "standart kalsın" dedi (Pzt–Cmt 09–18). **Sıradaki:** BACKLOG'dan kullanıcı seçecek. Açık küçük iş: rapordaki ünit doluluk oranı saat girilmeyince boş, varsayılan saatleri kullanabilir.

**2026-10-24 (gece, 6) — K-053 mobil takvim + vet dili, commit edilmedi.** Telefonda takvim gün görünümüyle açılır (masaüstü hafta). Vet'te ünit yerine "Oda" (takvim, randevu penceresi, şubeler, menü, rapor), kapı simgesi, vet'e uygun "İşlem" örneği. Randevu satırlarına vet'te `animal` + `owner` eklendi (patient dışında, AI'a gitmez); takvim, liste, randevu paneli/penceresi, brifing, "Açık kalan randevular" ve "Son eklenen hastalar" "Benekli (Köpek) — Patiler Sokak Hayvanları Derneği" biçiminde. Yeni entegrasyon testi (vet randevu satırı). lint/typecheck/test ve 151 entegrasyon testi temiz, openapi yeniden üretildi (yalnız önceki commit edilmemiş vet uçları). Vitrin vet 390 px'te bakıldı. **K-053 listesi bitti.** **Sıradaki:** commit (kullanıcı isterse), BACKLOG'daki şube çalışma saatleri arayüzü.

**2026-10-24 (gece, 5) — K-053 ilk kurulum + panel + kısa form, commit edilmedi.** Kayıtta otomatik ünit (diş "Ünit 1", vet "Muayene 1"; auth + isolation testleri buna göre). Gösterge panelinin üstünde günlük kartlar: Bugünkü tahsilat, Alacak, Randevusuz tedavi (diş) / Bu hafta aşı (vet), Yeni hasta (30 gün); Ekip/Şube kartları ve kurulumdaki "ünit ekleyin" adımı kalktı; telefonda 2 sütun. Yeni hasta formu kısa (ad, soyad, telefon, onaylar; vet'te sahip + hayvan adı/türü), gerisi "Diğer bilgiler" altında; hasta/hayvan/sahip formlarında Kaydet alta yapışık. "İyi akşamlar, Dr." selamlaması düzeltildi. Vitrin diş + vet 1280/390 px'te bakıldı. lint/typecheck/test ve 150 entegrasyon testi temiz, openapi değişmedi. Fark edilen boşluk: şube çalışma saatleri arayüzde girilemiyor (BACKLOG). **Sıradaki:** mobilde takvim gün görünümü + vet dili ("koltuk" yok; panel/brifing/son eklenenlerde hayvan + tür + sahip).

**2026-10-24 (gece, 4) — K-053 randevu penceresi, commit edilmedi.** Randevu penceresinde tarih/saatin altında "Boş saatler" çipleri: seçili ünit ve hekimin o günkü dolu saatleri (`/appointments/busy`, hasta verisi yok) ve şube çalışma saatlerine göre ilk 8 boş saat; kapalı günde "Şube bu gün kapalı", seçili saat doluysa uyarı. Hasta kartı/arama "Randevu ver" ve takvim "Yeni randevu" ilk boş saati kendisi seçer; akşam ya da kapalı günde sonraki açık güne geçer (Cumartesi gecesi → Pazartesi). Hekim varsayılanı: verilen hekim, yoksa giriş yapan hekim. Boş saat kodu `apps/api/src/assistant/slots.ts`'ten `packages/contracts/src/slots.ts`'e taşındı (API ve web ortak). Vitrin diş (1280 px) + vet (390 px) hesaplarıyla bakıldı; hekim rolüyle giriş yapılıp denenmedi. lint/typecheck/test ve 150 entegrasyon testi temiz, openapi değişmedi (yeni uç yok). **Sıradaki:** kayıtta "Ünite 1", günlük iş kartları, kısa hasta formu → mobil gün görünümü + vet dili (vet'te randevu "İşlem" örneği hâlâ dişçi metni).

**2026-10-24 (gece, 3) — K-053 hızlı arama, commit edilmedi.** Üst çubukta her sayfada "Hasta ara… ⌘K" (telefonda yalnız ikon); Ctrl/Cmd+K arama penceresini açar (asistanın kısayoluydu, asistan artık pencerenin son satırında "Asistana sor"). Sonuçta Enter → kart, satırda Randevu ver / Tahsilat al pencereleri sayfadan çıkmadan açılır. API: `GET /patients?q=` sayı girilince dosya no'yu da arar, `#12` yalnız dosya no (entegrasyon testi eklendi; vitrin verisinde de). Ayrıca kararsız `files.int.test` düzeltildi: lokal `/storage` imza doğrulaması kanonik olmayan base64url'yi kabul ediyordu (HATALAR). Vitrin diş + vet hesaplarıyla 1280/390 px'te bakıldı. lint/typecheck/test, 150 entegrasyon testi (dosya testi düzeltme sonrası ayrıca) temiz, openapi değişmedi. **Sıradaki:** randevu penceresinde boş saat + hekim varsayılanı → kayıtta "Ünite 1", günlük iş kartları, kısa hasta formu → mobil gün görünümü + vet dili.

**2026-10-24 (gece, 2) — K-053 iki madde daha, commit edilmedi.** Tahsilat penceresinde "bugün", geçmiş tarihli tahsilatın öğlen saati ve ilk taksit günü artık klinik saat dilimiyle (`wallNow`/`instant`, K-038). Hasta ve hayvan kartı başlığı ortak `PatientActions` bileşeninde: [Randevu ver] [Tahsilat al] [Düzenle] [⋯ → PDF'ler (diş), Sil]; telefonda Düzenle yalnız ikon, satır tek sıra. Boş Randevular sekmesinde "Randevu ver". Vitrin diş + vet hesaplarıyla 1280/390 px'te bakıldı, pencereler açılıyor. lint/typecheck/test temiz (yalnız web değişti; API'ye dokunulmadı). **Sıradaki:** hızlı arama (üst çubuk + Ctrl/Cmd+K) → randevu penceresinde boş saat + hekim varsayılanı → kayıtta "Ünite 1", günlük iş kartları, kısa hasta formu → mobil gün görünümü + vet dili.

**2026-10-24 (gece) — K-053 ilk parça tamam: randevu akışı + mantık düzeltmeleri, commit edilmedi.** API: `arrived` durumu (migration `0023_appointment_arrived`, lokal DB'ye uygulandı, API yeniden başlatıldı), `BLOCKING`'e girdi ve "ileri randevusu var mı" sorguları (bildirim, İletişim, klinik, aşılar, rapor, asistan) `arrived`'ı sayıyor; `GET /appointments/open`; aynı hastanın çakışan randevusu 409 `patient: true`; İletişim "Sonraki iş günü" (`nextOpenDay`, yanıtta `day`). Web: brifingde tek tık "Geldi", gösterge panelinde "Açık kalan randevular" kartı (Geldi/Gelmedi), randevu panelinde 5 durum + "Tedavi gir/Muayene gir" + "Tahsilat al", çakışma penceresinde "aynı hasta". Vitrin diş hesabıyla 1280 ve 390 px'te bakıldı. lint/typecheck/test, 149 entegrasyon testi temiz, openapi güncel. Vitrin yakalamasında `/appointments/open` yok (kart vitrinde görünmez). **Sıradaki (K-053 BACKLOG sırası):** tahsilat tarihinde klinik saat dilimi → hasta/hayvan kartı başlığı → hızlı arama → randevu penceresinde boş saat + hekim varsayılanı → kayıtta "Ünite 1", günlük iş kartları, kısa hasta formu → mobil gün görünümü + vet dili.

**2026-10-24 (akşam) — Kullanım kolaylığı incelemesi yapıldı, kararlar alındı (K-053), kod yazılmadı.** Kullanıcı "müşterinin kolayca kullanabilmesi çok önemli" dedi; panel diş (`vitrin-dis@klinik.test`) + vet (`vitrin-vet@klinik.test`) hesaplarıyla masaüstü ve 390 px'te gezildi. Bulunanlar: hasta kartında Randevu ver/Tahsilat al yok (Sil öne çıkıyor), hızlı arama yok, geçmiş randevular "Planlandı" kalıyor (Gelmeyenler/rapor elle işaretlemeye bağlı), randevu penceresi boş saat göstermiyor + hekim "Atanmadı", aynı hasta iki üniteye aynı saatte alınabiliyor, "Yarınki randevular" Cumartesi → Pazar, tahsilat tarihi tarayıcı TZ'si, yeni klinikte ünite yok → takvim kilitli, panelde işe yaramayan Ekip/Şube kartları, mobilde hafta görünümü okunmuyor, uzun yeni hasta formu, vet'te "koltuk" ve ad + sahip soyadı birleşimi. Kullanıcı önerilenlerin hepsini seçti, **diş ve vet için birlikte**. **Sıradaki:** K-053'ü BACKLOG sırasıyla uygula (önce API: `arrived` migration `0023`, hasta çakışması, sonraki iş günü; sonra web). V3c görüntü geçmişi bundan sonraya kaldı. Not: V2.1–V3b değişiklikleri hâlâ commit edilmedi.

**2026-10-24 — V3b tahliller tamam (K-052), kullanıcı testi bekliyor, commit edilmedi.** Tasarım turunda önerilenler seçildi; belge için kullanıcı "kimse elle değer girmez" dedi → yüklenen PDF/fotoğrafı AI okuyup forma dolduruyor (kaydetmeden önce hekim kontrol eder). Migration `0022_vet_labs` lokal DB'ye uygulandı, lokal API yeniden başlatıldı. 146 entegrasyon testi (yeni: `labs.int.test.ts`, AI okuma sahte modelle), birim testleri, lint/typecheck/format temiz, openapi.json güncel. Tarayıcıda `vet.localhost:3000` (`V5 Mırmır`, vettest2 kliniğinde AI asistan açıldı): sahte hemogram PDF'i (`ornek-hemogram.pdf`, oturum scratchpad'inde) yüklendi → ~7 sn'de panel, tarih, laboratuvar ve 9 değer doldu, aralık dışılar ▲/▼; kaydedince panele bağlandı, Hemogram ücreti Hizmetler'e düştü; ikinci (eski) sonuçla karşılaştırma tablosu + trend grafiği, Bilgiler özet kartı, muayeneden "Tahlil ekle" (muayene seçili gelir), ayarlarda panel düzenleme, karşılaştırmalı baskı; 390 px'te taşma yok. Gerçek maliyet: belge başına ~1,6 bin token (gpt-5.4-nano), ~0,001 $. Bulunan ve düzeltilen hata: belge, panel listesi yüklenmeden bırakılırsa sonuç panelsiz kaydediliyordu (okuma sonrası panel listesi sorgu önbelleğinden alınıyor). Vitrin yakalama betiğine tahlil uçları eklendi; vitrin verisi yeniden yakalanmadı. Sıradaki: V3c görüntü geçmişi tasarım turu.

**2026-10-23 (akşam) — V3a muayene + reçete tamam (K-051), kullanıcı testi bekliyor, commit edilmedi.** Tasarım turunda önerilenlerin hepsi seçildi: V3+ üç parça (V3a muayene + reçete → V3b tahliller → V3c görüntü), SOAP + vitaller, muayene ücreti otomatik + muayeneden kısa yollar, reçete stoktan önerilir ama düşmez. Migration `0021_vet_visits` lokal DB'ye uygulandı, lokal API yeniden başlatıldı. 140 entegrasyon testi (yeni: `visits.int.test.ts`), birim testleri, lint/typecheck/format temiz, openapi.json güncel. Tarayıcıda `vet.localhost:3000` (`V5 Mırmır`): iki muayene (kilo grafiği + ▲ değişim), muayene ücreti Hizmetler'e düştü, muayeneden reçete (2 ilaç), Uygulama yap ve Kontrol randevusu pencereleri hasta dolu açıldı, muayene raporu + A5 reçete baskısı, Bilgiler'de özet kartı, ayarlarda "Muayene ücreti", 390 px'te taşma yok; `localhost:3000` diş ayarları ve hasta dosyası baskısı değişmedi. Vitrin verisi yeniden yakalandı (V2.1 rozetleri, V5 paketleri, V3a uçları; vitrin vet hesabında muayene kaydı yok, sekme boş görünür); Vercel'deki vitrin yeniden dağıtılmadı. Sıradaki: V3b tahliller tasarım turu.

**2026-10-23 (devam) — V5 aşı paketleri + ürün eşleme tamam (K-050), kullanıcı testi bekliyor, commit edilmedi.** Tasarım turunda önerilen seçeneklerin hepsi seçildi: önce ürün ("Yalnız tür seç" ile türe geçiş), "Paketten düş" kendiliğinden açık ve kapatılabilir, stok yetersizse uyarı + kayıt, paket hayvan kartı → Aşılar → "Paket sat"tan. Migration `0020_vet_packages` lokal DB'ye uygulandı (içindeki veri güncellemesi önce FORCE RLS yüzünden boşa gitmişti → `NO FORCE … FORCE` ile düzeltildi, lokalde elle uygulandı; HATALAR). 135 entegrasyon testi (yeni: `packages.int.test.ts`), birim testleri, lint/typecheck/format temiz, openapi.json güncel. Tarayıcıda `vet.localhost:3000`: paket sat → kart (0/5), Uygulama yap → ürün aranıp seçilince lot/SKT doldu, "Paketten düş" göründü, kayıt pakete bağlandı (1/5, "Paketten" rozeti), stok 14 → 13 ve hareket geçmişinde lot/SKT; ayarlarda paket düzenleme, 390 px'te taşma yok; `localhost:3000` diş stok formunda değişiklik yok. Lokal vet hesabında test verisi: "Yavru kedi paketi" (hizmet + şablon), "Nobivac Tricat" ürünü, `V5 Mırmır` hayvanı. Web artık `next dev` ile 3000'de çalışıyor (önceki prod build durduruldu). Sıradaki: V3+ (muayene, reçete, tahlil, görüntü) tasarım turu.

**2026-10-23 — Veteriner geri bildirimi planlandı, kod yazılmadı.** Başka program kullanan bir veterinerden 9 madde geldi; plan `~/.claude/plans/veteriner-k-s-mlar-i-in-yeni-greedy-moth.md`, fazlar BACKLOG'da. Kullanıcı kararları: aşı paketi = satılan paket (uygulamalar paketten düşer); ürün ↔ uygulama türü eşlemesi stok ürününde (stoktan düşer, lot/SKT); yatışta dört parçanın hepsi (kafes panosu, tedavi çizelgesi, vitaller/notlar, sahibe durum mesajı). Sıra: V2.1 tekrar hatırlatma → V5 paketler → V3+ muayene/reçete/tahlil/görüntü → V6 yatış → V7 AI (ırk yatkınlığı, tahlil yorumu) → V4. Sahip portalı + sahip AI sohbeti, SKT takibi ve röntgen cihazı entegrasyonu backlog'da. Cevaplananlar: paket iptalinde yapılanların payı kalır, kalanı düşülür; yatış ücreti takvim günüyle. Açık: #18 röntgen cihazı (kullanıcı arkadaşına soracak).

**V2.1 tekrar hatırlatma tamam (K-049), kullanıcı testi bekliyor, commit edilmedi.** Tasarım turunda: sekme + rozet, bekleyenler soluk ve sonda, 7 gün arayla en çok 2 kez, ortak ayar. 131 entegrasyon testi (yeni test `vaccinations.int.test.ts` içinde) + birim testleri; lint/typecheck/format temiz, openapi.json güncel. Tarayıcıda `vet.localhost:3000` (Aşılar sekmeleri/rozetleri, İletişim → Aşı zamanı, ayar kartı, 390 px'te tablo sığıyor) ve `localhost:3000` diş (İletişim, ayarlar) kontrol edildi. Lokal vet hesabında `V21 Tarçın/Duman/Fıstık` test hayvanları duruyor. Vitrin verisi yeni alanları içermiyor (rozet görünmez) → `pnpm showcase:capture`. Next.js 16.4.0 → 16.4.2 (güvenlik yaması; web + site, `eslint-config-next` dahil): `next build` güvenlik uyarısıyla duruyordu; web, vitrin ve site build'leri, lint/typecheck/test temiz, prod build'de vet + diş duman testi geçti. Sıradaki: V5 (aşı paketleri + ürün eşleme) tasarım turu.

**2026-10-21 (gece) — Siteye AI asistan sahnesi eklendi (K-048 sonu), commit edilmedi.** Özelliklerden sonra, kendiliğinden oynayan 3 senaryo. Diş/Vet'e özel bölüm ve Geçiş bölümü denendi, kullanıcı gereksiz buldu, kaldırıldı. Dikey seçimi `components/vertical.tsx`'te ortak. Ardından paketlerden önce "Kurulumdan sonra da yanınızdayız" (destek + bakım) bölümü eklendi; yedek iddiası barındırma kararıyla doğrulanmalı. **Vercel'de yayında (2026-10-21):** site https://clinic-crm-site.vercel.app, vitrin https://clinic-crm-vitrin.vercel.app (vet: https://clinic-crm-vitrin-vet.vercel.app — tek dağıtıma alias, yeni vitrin dağıtımında `vercel alias set` tekrarlanmalı). Vitrin projesi: kök `apps/web`, çıktı `.next-showcase`, `SITE_ORIGIN` + `VET_HOST` env'de. Site iki vitrin adresiyle derlendi, iframe canlıda açılıyor. Sonra: özellik kartları vet'te vet içeriğine geçiyor (sahip–hayvan + aşı sahnesi, takvim/hatırlatma/makbuz metinleri), "Dört adımda başlayın" yatay ilerleyen adım çizgisi + geniş ekran olarak yeniden tasarlandı (asistan bölümüne benziyordu), vet ekran görüntüleri `public/steps/vet/` (canlı vet vitrininden). Panel hatası: vet Hizmet kataloğu ekleme formunda dişe özgü "Kapsam: Diş" / "Yapılınca şemada" alanları görünüyor. İletişim bilgisi, yasal metinler ve alan adı henüz yok (ACIK_SORULAR #15–17). Sıradaki: ayrı yazılım şirketi sitesi. Site yalnız `localhost:3100`'den açılmalı: vitrin CSP'si (`frame-ancestors`) başka portta iframe'i reddeder.

**2026-10-21 (akşam) — Tanıtım sitesi + interaktif panel önizlemesi (K-047, K-048), kullanıcı bakacak, commit edilmedi.** diocrm.com düzeninde `apps/site`; hero altında statik görsel yerine gerçek panelin vitrin build'i iframe'de (Diş / Veteriner anahtarı), menüler geziliyor, kayıt "Bu bir önizleme" uyarısı veriyor, DB/sunucu yok. Kullanıcı "ufak bir deneme, çok ayrıntı gerekmez" dedi.

- Lokal çalıştırma: `VET_HOST=vet.localhost:3200 pnpm --filter @clinic/web start:showcase` (önce `build:showcase`) → `localhost:3200` / `vet.localhost:3200`; site `pnpm --filter @clinic/site build` ve `out/`'u 3100'de servis et (`python3 -m http.server 3100` — CSP `frame-ancestors` varsayılanı `localhost:3100`).
- Veri: lokal dev DB'de `vitrin-dis@klinik.test` / `VitrinDis2026!x` ve `vitrin-vet@klinik.test` / `VitrinVet2026!x` (sahte, `pnpm showcase:seed`), `pnpm showcase:capture` → `apps/web/lib/showcase/data/`. Eski vet denemeleri `eski1-/eski2-vitrin-vet@…` olarak duruyor (önemsiz).
- Doğrulandı: iki dikeyde tüm menüler + sekmeler headless turda eksik uç/konsol hatası yok; yazma uyarısı, asistan sabit yanıtı, CSV; site 1440 px'te iframe içinde gezinme ve dikey değişimi, 390 px'te taşma yok (poster + "Tam ekran"); normal build'de vitrin kodu/verisi yok. lint, typecheck, test, test:int temiz.
- Sonraki tur (kullanıcı geri bildirimi, dio örnekleriyle): kaydırınca küçülüp yüzen header, hero'da renk geçişi, çizimli özellik kartları + taralı yan boşluklar, kendiliğinden ilerleyen 4 adım (vitrin ekran görüntüleri `apps/site/public/steps/`), marka renkli kapanış bandı + 4 sütunlu footer, tema geçişinde yayılan daire animasyonu, "Veteriner kliniği" seçilince bütün site yeşile (vet token'ları) ve pati logosuna geçer, `?v=vet` linki vet görünümüyle açar. Headless tarayıcı localhost iframe'ini engelliyor (`ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`); kullanıcının kendi Chrome'unda iframe'in açıldığı henüz teyit edilmedi. Teklif edildi, yapılmadı: site temasını iframe'e postMessage ile aktarmak.
- Yayın için bekleyen: ACIK_SORULAR #15–17 (alan adı, WhatsApp/e-posta, yasal metinler, barındırma). Yayın dışa dönük adım, kullanıcı onayıyla.

**2026-10-21 (devam) — Veteriner V2: aşılar tamam (K-046), kullanıcı testi bekliyor, commit edilmedi.** Tasarım turunda kullanıcı önerilen seçeneklerin hepsini seçti: seri + tekrar takvimi, aşı yapılınca bağlı hizmet otomatik ücretlendirilir, hatırlatma 7 gün önce ve ayarlanabilir, yeni doz öncekini kapatır.

- Migration `0019_vaccinations` lokal DB'ye uygulandı. Hayvan kartında "Aşılar" sekmesi ve özet kartı, menüde "Aşılar" (`/vaccinations`), gösterge panelinde "Yaklaşan aşılar", İletişim'de "Aşı zamanı" listesi (vet şablonları sahibe hitap eder: `{hayvan}`, `{asi}`), Klinik ayarları → Aşılar, aşı karnesi baskısı.
- 130 entegrasyon testi (yeni: `vaccinations.int.test.ts`) + birim testleri (seri/tarih hesabı, mesaj boşlukları); lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda `vet.localhost:3000`: aşı yap (doz 1→2→3 önerisi, 21/365 gün hesabı), önceki dozun kapanması, hizmetin hesaba düşmesi, Aşılar listesi (390 px'te taşma yok), ayarlar, İletişim, karne baskısı; `localhost:3000` dental turunda gerileme yok.
- HUKUK: aşı hatırlatması bilgilendirme sayıldı (izin aranmıyor), avukat onayı bekliyor. Sıradaki: V3 (muayene + reçete). Başlamadan tasarım turu yapılacak.

**2026-10-21 — Veteriner dikeyi: V0 + V1 tamam (K-044, K-045), kullanıcı testi bekliyor, commit edilmedi.** Plan: `~/.claude/plans/veteriner-eklentilerini-planlayal-m-bunu-snoopy-moonbeam.md`, fazlar BACKLOG'da.

- **Düzeltme (V0):** dev'de "runtime data during prerendering" hatası alınıyordu. Kök layout `app/[vertical]/` altına taşındı; proxy host'a göre içeride `/<dikey>/…` yoluna rewrite ediyor (HATALAR, K-044). Bu değişiklikle `apps/web/app` altındaki bütün sayfalar `git mv` ile taşındı; taşımalar index'te hazır bekliyor.
- **V1:** migration `0018_veterinary` lokal DB'ye uygulandı. Sahipler (`/clients`, sahip kartı + birleşik hesap), yeni hasta penceresi (sahip + hayvan), hayvan kartı (tür ikonu, uyarı rozetleri, sahip bağlantısı + Ara/WhatsApp), Hizmetler sekmesi (hızlı ekle, yapılanlar, teklif), seçici ve listede tür/sahip bilgisi. Tasarım kararları K-045'te.
- 125 entegrasyon testi (yeni: `veterinary.int.test.ts`), lint/typecheck/format temiz, openapi.json güncel. Headless tarayıcıda `vet.localhost:3000` üzerinde doğrulandı: yeni sahip + hayvan, hizmet ekleme, teklif, sahip kartından ikinci hayvan, hayvan seçerek tahsilat, sahip listesinde toplam borç, sahip adıyla hasta araması, 390 px'te yatay taşma yok. `localhost:3000` dental turunda gerileme yok. Lokal hesaplar: `vettest2@klinik.test` / `VetTest2026!x` (vet), `distest3@klinik.test` / `DisTest2026!x` (dental), ikisi de DEMO_MODE'da 2FA'sız.
- Canlıya çıkmadan önce: Kamal web config'ine `VET_HOST` ve `NEXT_PUBLIC_VET_BRAND_NAME` eklenmeli (ad: ACIK_SORULAR #14).

**2026-10-20 akşam:** demoda iki hata düzeltildi ve push edildi — anamnez `VALIDATION_FAILED` (`medications: null`, `462b73f`) ve hasta bilgisi düzenlemesinin hiç kaydetmemesi (`dirtyFields`, `7fff557`); sunucuda `git pull && infra/scripts/demo-server.sh up` (build'li) gerekiyor. Barındırma + AI maliyet analizi `ACIK_SORULAR.md` #13'te, kullanıcı sonra değerlendirecek. Not: demo VM 4 OCPU / 24 GB ama Oracle'ın resmi ücretsiz kotası artık 2 OCPU / 12 GB — VM durdurulursa sebep bu olabilir. **Satış sunumu (2026-10-20, ilk taslak):** Claude Design kanvası https://claude.ai/artifact/3q6Abmvnp4DwxkP1F8kdPM — 9 yatay slayt (16:9), az yazı, AI farkı öne çıkıyor, klinik adı/fiyat yok (paketler "Fiyat görüşmede"), ayrıntı canlı demoda. Ekran görüntüleri lokal demodan (sahte veri). Kapanış slaytındaki "Demoyu açın" düğmesi şu anki hızlı tünel adresine bağlı (`bright-mountains-rehabilitation-parents.trycloudflare.com`, 2026-10-20); sunucu yeniden başlarsa slayttaki link güncellenmeli. WhatsApp slaytı "Yakında: otomatik gönderim" diyor (gönderim F3). Kullanıcı inceleyecek.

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
