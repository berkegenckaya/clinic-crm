import { ApiError } from "./api"

/** API error codes → Turkish UI text. Unknown codes get a generic message. */
const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "E-posta veya şifre hatalı.",
  ACCOUNT_LOCKED: "Çok sayıda hatalı deneme. Hesap 15 dakika kilitlendi.",
  INVALID_TOTP: "Doğrulama kodu hatalı.",
  MFA_TOKEN_INVALID: "Doğrulama süresi doldu, lütfen tekrar giriş yapın.",
  MFA_REQUIRED: "Bu işlem için iki adımlı doğrulama gerekli.",
  EMAIL_TAKEN: "Bu e-posta adresiyle zaten bir hesap var.",
  TOKEN_INVALID: "Bağlantının süresi dolmuş veya daha önce kullanılmış.",
  INVITATION_INVALID: "Davet geçersiz, süresi dolmuş ya da kullanılmış.",
  PERMISSION_DENIED: "Bu işlem için yetkiniz yok.",
  OWNER_ONLY: "Bu işlemi yalnızca klinik sahibi yapabilir.",
  LAST_OWNER: "Klinikte en az bir aktif sahip kalmalı.",
  CLINIC_SUSPENDED: "Klinik hesabı askıya alınmış. Lütfen destek ile iletişime geçin.",
  CLINIC_NOT_SELECTED: "Lütfen bir klinik seçin.",
  NOT_A_MEMBER: "Bu kliniğin üyesi değilsiniz.",
  VERSION_CONFLICT:
    "Kayıt siz düzenlerken başka biri tarafından değiştirildi. Sayfayı yenileyip tekrar deneyin.",
  NATIONAL_ID_EXISTS: "Bu TC kimlik numarasıyla kayıtlı bir hasta var.",
  INVALID_PHONE: "Telefon numarası geçersiz.",
  INVALID_BRANCH: "Geçersiz şube.",
  TOTP_ALREADY_ENABLED: "İki adımlı doğrulama zaten açık.",
  CSRF_FAILED: "Oturum doğrulanamadı. Sayfayı yenileyin.",
  VALIDATION_FAILED: "Lütfen formdaki alanları kontrol edin.",
  NOT_FOUND: "Kayıt bulunamadı.",
  INVALID_UNIT: "Seçilen ünit bulunamadı ya da pasif.",
  INVALID_PATIENT: "Seçilen hasta bulunamadı.",
  INVALID_DOCTOR: "Seçilen hekim bulunamadı ya da pasif.",
  APPOINTMENT_OVERLAP: "Bu saatte ünit veya hekimin başka randevusu var.",
  CATALOG_NOT_EMPTY: "Katalog boş değil; varsayılan liste yalnız boş kataloğa yüklenir.",
  CATALOG_ITEM_IN_USE: "Bu tedavi bir planda kullanılıyor. Silmek yerine pasif yapın.",
  INVALID_CATALOG_ITEM: "Seçilen tedavi katalogda yok ya da pasif.",
  INVALID_LOCATION: "Bu tedavi için diş, yüzey veya çene seçin.",
  PLAN_LOCKED:
    "Bu plan kilitli: reddedilen planlar düzenlenemez, onaylı plandan kalem silinemez (iptal edin).",
  PLAN_NOT_APPROVED: "Tedaviyi yapıldı olarak işaretlemek için önce planı onaylayın.",
  PLAN_HAS_DONE_ITEMS: "Planda yapılmış tedavi var; önce onları geri alın.",
  ITEM_NOT_PLANNED: "Yalnız planlanan tedavilerin fiyatı ve indirimi değiştirilebilir.",
  DISCOUNT_TOO_HIGH: "İndirim, tedavi fiyatından büyük olamaz.",
  NOTHING_TO_DISCOUNT: "Planda fiyatı olan, yapılmamış tedavi yok.",
  INVALID_PLAN: "Seçilen plan bu hastaya ait değil.",
  FUTURE_DATE: "İleri tarihli tahsilat girilemez.",
  PAYMENT_CANCELLED: "Bu hareket zaten iptal edilmiş.",
  SCHEDULE_EXISTS: "Hastanın zaten bir taksit planı var; önce onu kaldırın.",
  ASSISTANT_DISABLED: "AI asistan bu klinikte kapalı. Klinik ayarlarından açılabilir.",
  ASSISTANT_UNAVAILABLE: "AI asistan şu an kullanılamıyor (sunucuda model tanımlı değil).",
  ASSISTANT_QUOTA:
    "Bu ayın AI kullanım sınırı doldu. Asistan gelecek ay yeniden açılır; kullanım Klinik ayarlarında görünür.",
  ASSISTANT_ERROR: "Asistan cevap veremedi. Biraz sonra tekrar deneyin.",
  ASSISTANT_INVALID_MESSAGES: "Sohbet geçmişi okunamadı. Yeni bir sohbet başlatın.",
  ASSISTANT_RANGE: "Tarih aralığı çok uzun; en fazla bir aylık randevu listelenebilir.",
  HTTP_429: "Çok fazla deneme yaptınız. Biraz bekleyip tekrar deneyin.",
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? "Bir hata oluştu. Lütfen tekrar deneyin."
  return "Sunucuya ulaşılamadı. Bağlantınızı kontrol edin."
}
