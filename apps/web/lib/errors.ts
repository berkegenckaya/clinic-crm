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
  SMS_PASSWORD_REQUIRED: "SMS hesabının şifresini girin.",
  SMS_NOT_CONFIGURED: "Önce SMS hesabını kaydedin.",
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
  INVALID_DATE:
    "Tarih geçersiz: aşı tarihi ileride olamaz, sonraki doz aşı tarihinden sonra olmalı.",
  INVALID_DOSE: "Doz, aşının seri doz sayısını aşamaz; tek dozluk aşılarda doz seçilmez.",
  INVALID_VACCINE_TYPE: "Seçilen aşı bulunamadı ya da pasif.",
  VACCINE_TYPE_IN_USE: "Bu aşı kayıtlarda kullanılmış; silmek yerine pasif yapın.",
  SERIES_INTERVAL_REQUIRED: "Birden çok dozlu seride doz aralığı gerekli.",
  APPOINTMENT_OVERLAP: "Bu saatte ünitin, hekimin ya da hastanın başka randevusu var.",
  SHOWCASE_READ_ONLY: "Bu bir önizleme: kayıt ve değişiklik kapalı.",
  SHOWCASE_NO_FIXTURE: "Bu ekran önizlemede yok.",
  CATALOG_NOT_EMPTY: "Katalog boş değil; varsayılan liste yalnız boş kataloğa yüklenir.",
  CATALOG_ITEM_IN_USE: "Bu tedavi bir planda kullanılıyor. Silmek yerine pasif yapın.",
  INVALID_CATALOG_ITEM: "Seçilen tedavi katalogda yok ya da pasif.",
  INVALID_LOCATION: "Bu tedavi için diş, yüzey veya çene seçin.",
  PLAN_LOCKED:
    "Bu plan kilitli: kabul edilmeyen planlar düzenlenemez, kabul edilen plandan kalem silinemez (iptal edin).",
  PLAN_NOT_APPROVED:
    "Tedaviyi yapıldı olarak işaretlemek için önce planı “kabul etti” olarak işaretleyin.",
  PLAN_HAS_DONE_ITEMS: "Planda yapılmış tedavi var; önce onları geri alın.",
  ITEM_NOT_PLANNED: "Yalnız planlanan tedavilerin fiyatı ve indirimi değiştirilebilir.",
  DISCOUNT_TOO_HIGH: "İndirim, tedavi fiyatından büyük olamaz.",
  NOTHING_TO_DISCOUNT: "Planda fiyatı olan, yapılmamış tedavi yok.",
  INVALID_PLAN: "Seçilen plan bu hastaya ait değil.",
  FUTURE_DATE: "İleri tarihli tahsilat girilemez.",
  PAYMENT_CANCELLED: "Bu hareket zaten iptal edilmiş.",
  SCHEDULE_EXISTS: "Hastanın zaten bir taksit planı var; önce onu kaldırın.",
  FEATURE_DISABLED: "Bu bölüm hesabınızda kullanıma kapalı. Açılması için bizimle iletişime geçin.",
  PLATFORM_ROLE: "Bu işlem için platform yetkiniz yok.",
  TOTP_NOT_ENABLED: "Bu kullanıcının iki adımlı doğrulaması zaten kapalı.",
  MEMBER_INACTIVE: "Pasif bir üye klinik sahibi yapılamaz.",
  ALREADY_OWNER: "Bu kullanıcı zaten klinik sahibi.",
  ANNOUNCEMENT_ENDS_IN_PAST: "Bitiş zamanı geçmişte olamaz.",
  ANNOUNCEMENT_PERIOD: "Bitiş zamanı başlangıçtan sonra olmalı.",
  ASSISTANT_DISABLED: "AI asistan bu klinikte kapalı. Klinik ayarlarından açılabilir.",
  ASSISTANT_UNAVAILABLE: "AI asistan şu an kullanılamıyor (sunucuda model tanımlı değil).",
  ASSISTANT_QUOTA:
    "Bu ayın AI kullanım sınırı doldu. Asistan gelecek ay yeniden açılır; kullanım Klinik ayarlarında görünür.",
  ASSISTANT_ERROR: "Asistan cevap veremedi. Biraz sonra tekrar deneyin.",
  ASSISTANT_INVALID_MESSAGES: "Sohbet geçmişi okunamadı. Yeni bir sohbet başlatın.",
  ASSISTANT_RANGE: "Tarih aralığı çok uzun; en fazla bir aylık randevu listelenebilir.",
  UPLOAD_MISSING: "Dosya yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.",
  UPLOAD_SIZE_MISMATCH: "Yüklenen dosya beklenenden farklı. Tekrar deneyin.",
  FILE_TOO_LARGE: "Dosya çok büyük (en fazla 100 MB).",
  LAB_FILE_TOO_LARGE: "Belge okunamayacak kadar büyük (en fazla 10 MB). Değerleri elle girin.",
  LAB_FILE_UNSUPPORTED:
    "Bu dosya türü okunamıyor. PDF, JPEG, PNG ya da WebP yükleyin; belge yine de eklendi.",
  LAB_READ_FAILED: "Belge okunamadı. Biraz sonra tekrar deneyin ya da değerleri elle girin.",
  INVALID_VISIT: "Seçilen muayene bu hastaya ait değil.",
  INVALID_LAB_PANEL: "Seçilen tahlil paneli bulunamadı.",
  INVALID_FILE: "Seçilen belge bu hastaya ait değil ya da silinmiş.",
  CONTENT_TYPE_MISMATCH: "Dosya türü değişti. Tekrar seçip yükleyin.",
  STORAGE_URL_INVALID: "Bağlantının süresi doldu. Sayfayı yenileyin.",
  THUMBNAIL_NOT_IMAGE: "Önizleme yalnız resimler için yapılır.",
  VERTICAL_MISMATCH: "Bu bölüm bu klinik türünde kullanılmıyor.",
  CLIENT_HAS_PATIENTS: "Bu sahibin kayıtlı hayvanları var. Önce hayvanları başka sahibe taşıyın.",
  MICROCHIP_EXISTS: "Bu mikroçip numarası başka bir hayvanda kayıtlı.",
  INVALID_CLIENT: "Seçilen sahip bulunamadı.",
  SPECIES_REQUIRED: "Hayvanın türünü seçin.",
  LAST_NAME_REQUIRED: "Kişi olan sahip için soyad gerekli.",
  HTTP_429: "Çok fazla deneme yaptınız. Biraz bekleyip tekrar deneyin.",
}

/** Netgsm / SMS delivery codes (K-041), shown on failed messages and in SMS settings. */
export const SMS_ERRORS: Record<string, string> = {
  "20": "Mesaj metni hatalı ya da çok uzun.",
  "30": "SMS kullanıcı adı veya şifresi hatalı ya da hesabın API izni yok.",
  "40": "SMS başlığı sağlayıcıda tanımlı değil.",
  "50": "Hesap İYS kontrollü gönderime açık değil.",
  "51": "Hesapta İYS marka bilgisi bulunamadı.",
  "70": "Sağlayıcı isteği kabul etmedi (eksik ya da hatalı bilgi).",
  "80": "SMS gönderim limiti aşıldı.",
  "85": "Aynı numaraya kısa sürede çok fazla SMS gönderildi.",
  "100": "SMS sağlayıcısında sistem hatası. Biraz sonra tekrar deneyin.",
  "101": "SMS sağlayıcısında sistem hatası. Biraz sonra tekrar deneyin.",
  NETWORK: "SMS sağlayıcısına ulaşılamadı.",
  UNSUPPORTED_NUMBER: "Yalnız Türkiye cep telefonu numaralarına SMS gönderilebilir.",
  SMS_NOT_CONFIGURED: "SMS hesabı ayarlanmamış.",
}
export const smsErrorText = (code: string | null | undefined) =>
  code ? (SMS_ERRORS[code] ?? `SMS gönderilemedi (kod ${code}).`) : ""

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError && e.code.startsWith("SMS_PROVIDER_"))
    return smsErrorText(e.code.slice("SMS_PROVIDER_".length))
  if (e instanceof ApiError) return MESSAGES[e.code] ?? "Bir hata oluştu. Lütfen tekrar deneyin."
  return "Sunucuya ulaşılamadı. Bağlantınızı kontrol edin."
}
