# Felaket kurtarma (DR)

**Hedefler:** RPO ≤ 5 dk (veri kaybı), RTO ≤ 1 saat (hizmetin dönmesi).

## Neler yedekleniyor

| Varlık                | Nasıl                                                       | Saklama |
| --------------------- | ----------------------------------------------------------- | ------- |
| Postgres (production) | RDS otomatik yedek + point-in-time (WAL)                    | 7 gün   |
| Aynısı, ikinci bölge  | `aws_db_instance_automated_backups_replication` → eu-west-1 | 7 gün   |
| Dosyalar (S3)         | Versioning; silinen/üzerine yazılan sürüm                   | 90 gün  |
| Valkey (kuyruk)       | AOF diskte; asıl doğruluk Postgres'te (outbox, F3)          | —       |
| Kod, imajlar, altyapı | Git, ECR (son 50 imaj), Terraform                           | —       |

## Otomatik doğrulama

`.github/workflows/restore-drill.yml` her pazar: PITR gecikmesi < 15 dk mı → en son ana geri yükle → şema/tablolar kontrol → sil. Başarısızsa GitHub e-posta atar.

## Senaryolar

**Uygulama host'u bozuldu (donanım):** CloudWatch alarmı otomatik `recover` (aynı IP, disk). Olmazsa: `terraform apply` (yeni instance) → Deploy workflow'u `setup: true` ile çalıştır → DNS aynı Elastic IP.

**Kötü deploy:** Deploy workflow'u `rollback_to: <önceki SHA>` (ya da `kamal rollback`). Migration'lar geriye uyumlu olduğu için şema geri alınmaz.

**Veri bozuldu / yanlışlıkla silindi:** RDS point-in-time restore → yeni instance (`clinic-crm-production-restore`) → doğrula → SSM `DATABASE_URL` / `DB_HOST` güncelle (Terraform) → yeniden deploy. Tek kayıt gerekiyorsa restore'dan ilgili satırlar elle taşınır, audit'e not.

**Frankfurt bölgesi tamamen kapalı:** eu-west-1'deki replike yedekten restore + Terraform ile o bölgede ortam (provider region değişkeni) — manuel, RTO hedefinin dışında; nadir senaryo.

**Sır sızdı:** İlgili SSM parametresini değiştir (Terraform `random_*` kaynağını `-replace`), yeniden deploy. JWT anahtarı değişirse tüm oturumlar düşer (beklenen). `DATA_ENCRYPTION_KEY`/`LOOKUP_HMAC_KEY` rotasyonu yeniden şifreleme gerektirir — prosedür BACKLOG'da.
