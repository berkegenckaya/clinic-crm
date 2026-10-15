# Test rehberi

Uygulamayı baştan sona bir klinik gibi kullanıp bir şeyin bozuk ya da anlaşılmaz olup olmadığına bakacaksın. Yaklaşık 20 dakika sürer.

## Giriş

Kurulumdan sonra (`pnpm local:setup`, `pnpm dev`) başka bir terminalde bir kez `pnpm local:demo` çalıştır. Sonra http://localhost:3000 adresinde:

- E-posta: `demo@klinik.test`
- Şifre: `DemoKlinik2026!`

İlk girişte bir QR kod çıkar. Telefonundaki doğrulayıcı uygulamayla (Google Authenticator vb.) okutup 6 haneli kodu gir.

## Akış

Sırayla yap. Her adımda ekranda doğru görünüyor mu, anlaşılır mı, hata var mı diye bak.

**1. Klinik hazırlığı**

- Klinik ayarları → Tedavi kataloğu: "Varsayılan listeyi yükle" (boşsa), sonra birkaç tedaviye fiyat gir. Örnek: Kompozit dolgu 2.500, Zirkonyum kron 12.500.
- Şubeler ve üniteler: Merkez şubesine bir ünit ekle.

**2. Hasta**

- Hastalar → Yeni hasta: iki hasta ekle (ad, soyad, telefon yeter).

**3. Tedavi**

- Birinci hastayı aç → Tedavi sekmesi. Bir dişe tıkla, Kompozit dolgu ekle.
- Planı onayla, sonra dolguyu ✓ ile "yapıldı" işaretle. Şemada dolgu görünmeli.

**4. Randevu**

- Randevular: boş bir saate tıkla, hasta seç, kaydet. Sürükleyip başka saate taşı.

**5. Ödeme**

- Hastanın Finans sekmesi: borç, yapılan tedavi tutarı kadar görünmeli.
- Tahsilat al: borcun bir kısmını gir. Çıkan bildirimdeki "Makbuz" ile makbuzu aç.
- Bir tahsilatı iptal et (gerekçe yaz). Bakiye geri artmalı.

**6. İndirim ve taksit**

- Tedavi sekmesinde yapılmamış bir tedavinin fiyatına tıkla, indirim gir.
- Finans sekmesinde Taksit planı oluştur (3 taksit, ilk vade dün). İlk taksit "Gecikti" görünmeli.

**7. Bildirimler**

- Sağ üstteki zile bak: geciken taksit burada görünmeli. Tıklayınca hastanın Finans sekmesine gitmeli.
- Gecikmiş taksidi tamamen tahsil et: bildirim kendiliğinden kalkmalı.

**8. Finans sayfası**

- Sol menü → Finans: Özet, Borçlular, Taksitler ve Kasa sekmelerine göz at. Rakamlar yaptıklarınla uyuşuyor mu?
- Giderler sekmesinden bir gider ekle.

**9. Telefon görünümü**

- Tarayıcı penceresini daralt (yaklaşık 390 piksel). Hiçbir şey taşmamalı, menüler kullanılabilmeli. Koyu temayı da aç.

## Not alırken

Bir sorun görürsen şunları yaz:

- Hangi adımda (örn. "5. adım, tahsilat")
- Ne yaptın, ne bekledin, ne oldu
- Mümkünse ekran görüntüsü

İngilizce bir mesaj ya da "bir hata oluştu" gibi belirsiz bir uyarı da sorundur, yaz.

## Henüz yapılmadı (yazmana gerek yok)

Stok, İletişim ve Raporlar menüleri "Yakında". E-posta/SMS gönderimi, fatura ve döviz yok.

Sıfırdan başlamak istersen: `pnpm db:down -v`, sonra `pnpm local:setup` ve `pnpm local:demo` (tüm denemeler silinir).
