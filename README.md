# Clinic CRM

Diş klinikleri için web tabanlı hasta, randevu ve tedavi yönetimi.

Bu belge uygulamayı **kendi bilgisayarında çalıştırıp denemek** isteyenler içindir. Kurulum yaklaşık 5 dakika sürer.

---

## 1. Gerekenler

| Araç                                                                              | Sürüm | Kontrol       |
| --------------------------------------------------------------------------------- | ----- | ------------- |
| [Node.js](https://nodejs.org)                                                     | 24+   | `node -v`     |
| pnpm                                                                              | 12    | `pnpm -v`     |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) (veya OrbStack) | —     | `docker info` |

- **pnpm yoksa:** `corepack enable` (Node ile birlikte gelir). Doğru sürüm otomatik seçilir.
- **Node 24 yoksa:** [nvm](https://github.com/nvm-sh/nvm) kuruluysa proje klasöründe `nvm install && nvm use` yeterli.
- Docker Desktop **açık** olmalı. Veritabanı onun içinde çalışır; bilgisayarına ayrıca Postgres kurman gerekmez.

Kullanılan portlar: `3000` (web), `4000` (API), `54320` (Postgres), `63790` (Valkey). Bunlar boş olmalı.

## 2. Kurulum (bir kez)

Proje klasöründe:

```bash
pnpm local:setup
```

Bu komut sırasıyla şunları yapar:

1. Bağımlılıkları kurar.
2. `apps/api/.env` dosyasını rastgele güvenlik anahtarlarıyla oluşturur.
3. Docker'da veritabanını başlatır.
4. API'yi derler.
5. Veritabanı tablolarını oluşturur.

Sonunda **"Hazır!"** yazar. Hazır demo hesabı için `pnpm dev` açıkken ayrı terminalde `pnpm local:demo` çalıştır; giriş bilgileri ve test senaryoları `docs/TEST_SENARYOLARI.md` içinde. Komutu tekrar çalıştırmak güvenlidir; mevcut verilere dokunmaz.

**AI asistanı denemek için:** `apps/api/.env` dosyasına `OPENAI_API_KEY=sk-...` satırını ekle ve API'yi yeniden başlat. Sonra panelde Klinik ayarları → Genel → "Asistanı bu klinikte aç"; sağ alttaki ✦ butonundan kullanılır. Anahtar yoksa uygulamanın geri kalanı normal çalışır.

## 3. Çalıştırma

```bash
pnpm dev
```

Tarayıcıda **http://localhost:3000** adresini aç. Durdurmak için terminalde `Ctrl+C`.

Sonraki günlerde yalnızca Docker Desktop'ı açıp `pnpm dev` çalıştırman yeterli. Veritabanı kapandıysa önce `pnpm db:up` çalıştır.

## 4. İlk giriş

1. **Kayıt ol** ekranında bir klinik adı, adın, e-posta ve şifre gir. E-posta gerçek olmak zorunda değil (`deneme@klinik.test` gibi).
2. **İki adımlı doğrulama zorunlu** (klinik sahibi için): telefonundaki bir doğrulayıcı uygulamayla ekrandaki QR kodu okut. Google Authenticator, Microsoft Authenticator, 1Password vb. olabilir. Uygulamanın verdiği 6 haneli kodu gir.
3. Panele girdin. Yeni klinikte bir "Merkez" şubesi ve hazır tedavi listesi (fiyatsız) gelir.

> **E-postalar gönderilmez.** Doğrulama, şifre sıfırlama ve ekip daveti e-postaları `pnpm dev` çalışan terminalde `[dev mail]` satırı olarak görünür. İçindeki linki kopyalayıp tarayıcıda açabilirsin.

## 5. Ne test edilebilir?

Önerilen sıra:

| #   | Nerede                                | Ne yap                                                                                                                                |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Klinik ayarları → Tedavi kataloğu** | Birkaç tedaviye fiyat gir (ör. Zirkonyum kron 12.500)                                                                                 |
| 2   | **Şubeler ve üniteler**               | "Merkez" şubesine en az bir ünit (koltuk) ekle. Randevu takvimi için gerekli.                                                         |
| 3   | **Hastalar → Yeni hasta**             | Birkaç hasta ekle                                                                                                                     |
| 4   | Hasta kartı → **Anamnez**             | Hastalık, alerji ve ilaç işaretle. Kritik olanlar hasta adının yanında kırmızı/turuncu rozet olarak görünür.                          |
| 5   | Hasta kartı → **Tedavi**              | Diş şemasında diş/yüzey seç, bulgu ve tedavi ekle. Planı onayla, bir tedaviyi "yapıldı" işaretle; şema güncellenir.                   |
| 6   | Hasta kartı → **Bilgiler**            | Anamnez, tedavi ve randevu özetlerinin tek ekranda görünmesi                                                                          |
| 7   | **Randevular**                        | Boş saate tıklayıp randevu ver, sürükleyerek taşı, gün/hafta görünümü                                                                 |
| 8   | **Tedaviler**                         | Hastaya göre gruplu liste. Arama, tedavi türü, bekleme süresi, tarih aralığı ve sıralama filtreleri.                                  |
| 9   | Dışa aktarma                          | Plan kartında **Yazdır**: teklif PDF'i. Hasta kartında **Dışa aktar**: hasta dosyası ve tedavi geçmişi. Listelerde **Excel'e aktar**. |
| 10  | **Ekip**                              | Asistan veya hekim davet et (link terminalde), başka bir tarayıcı/gizli pencerede o rolle giriş yapıp yetkileri dene                  |

Ekranın sağ üstünden açık/koyu tema seçilebilir. Telefon genişliğinde de denemek faydalı olur.

**Geri bildirim için:** hangi ekranda, ne yaptın, ne bekledin, ne oldu? Ekran görüntüsü çok işe yarar.

## 6. Sorun giderme

| Belirti                                    | Çözüm                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `Docker çalışmıyor`                        | Docker Desktop'ı aç, simgesi "running" olunca komutu tekrarla                                                |
| `port is already allocated` / `EADDRINUSE` | Portu kullanan programı kapat (`lsof -i :3000` ile bul)                                                      |
| "Sunucuya ulaşılamadı"                     | API çalışmıyor: `pnpm dev` terminalindeki hatayı oku; çoğunlukla veritabanı kapalıdır, `pnpm db:up` çalıştır |
| 2FA kodu kabul edilmiyor                   | Bilgisayarın ve telefonun saati otomatik ayarlı olmalı                                                       |
| Doğrulayıcı uygulamayı kaybettin           | Başka bir e-postayla yeniden kayıt ol (lokal deneme verisi)                                                  |
| Her şeyi sıfırlamak istiyorum              | `docker compose -f infra/docker-compose.yml down -v` (**tüm lokal veriyi siler**), sonra `pnpm local:setup`  |

API belgesi (Swagger): http://localhost:4000/api/docs

---

Geliştirici belgeleri `docs/` altında: mimari kararlar `KARARLAR.md`, kurulum ve deploy `KURULUM.md`, güncel durum `DURUM.md`.
