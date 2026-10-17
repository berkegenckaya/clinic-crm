import type { ImportAppointmentRow, ImportPatientRow, ImportRowResult } from "@clinic/contracts"
import {
  minutesBetween,
  parseDateTime,
  parseDuration,
  parseGender,
  parseStatus,
  parseTime,
  type FieldDef,
} from "@/lib/import"

export type ImportKind = "patients" | "appointments"

export const PATIENT_FIELDS: FieldDef[] = [
  {
    key: "ref",
    label: "Hasta no (eski program)",
    aliases: [
      "hasta no",
      "hasta numarası",
      "dosya no",
      "kayıt no",
      "hasta kodu",
      "kod",
      "id",
      "no",
    ],
  },
  {
    key: "fullName",
    label: "Ad soyad (tek sütun)",
    aliases: [
      "ad soyad",
      "adı soyadı",
      "hasta adı",
      "hasta",
      "hasta ad soyad",
      "isim soyisim",
      "ad soyadı",
    ],
  },
  { key: "firstName", label: "Ad", aliases: ["ad", "adı", "isim", "first name", "firstname"] },
  {
    key: "lastName",
    label: "Soyad",
    aliases: ["soyad", "soyadı", "soyisim", "last name", "lastname"],
  },
  {
    key: "phone",
    label: "Telefon",
    aliases: [
      "telefon",
      "tel",
      "cep",
      "cep telefonu",
      "gsm",
      "cep no",
      "telefon no",
      "phone",
      "mobile",
    ],
  },
  { key: "email", label: "E-posta", aliases: ["e-posta", "eposta", "email", "mail"] },
  {
    key: "birthDate",
    label: "Doğum tarihi",
    aliases: ["doğum tarihi", "d. tarihi", "doğum", "birthdate"],
  },
  { key: "gender", label: "Cinsiyet", aliases: ["cinsiyet", "gender"] },
  {
    key: "nationalId",
    label: "TC kimlik no",
    aliases: ["tc", "tc no", "tc kimlik", "tc kimlik no", "kimlik no", "tckn"],
  },
  { key: "address", label: "Adres", aliases: ["adres", "address"] },
  { key: "source", label: "Nereden buldu", aliases: ["kaynak", "nereden", "referans kaynağı"] },
  { key: "notes", label: "Not", aliases: ["not", "notlar", "açıklama", "notes"] },
]

export const APPOINTMENT_FIELDS: FieldDef[] = [
  {
    key: "patientRef",
    label: "Hasta no (eski program)",
    aliases: ["hasta no", "hasta numarası", "dosya no", "hasta kodu", "kayıt no"],
  },
  {
    key: "patientName",
    label: "Hasta adı soyadı",
    aliases: ["hasta", "hasta adı", "ad soyad", "adı soyadı", "hasta ad soyad", "isim"],
  },
  {
    key: "patientPhone",
    label: "Hasta telefonu",
    aliases: ["telefon", "tel", "cep", "gsm", "cep telefonu"],
  },
  {
    key: "date",
    label: "Tarih (saat de olabilir)",
    aliases: ["tarih", "randevu tarihi", "gün", "date", "başlangıç tarihi"],
    required: true,
  },
  {
    key: "time",
    label: "Başlangıç saati",
    aliases: ["saat", "başlangıç", "başlangıç saati", "randevu saati", "time"],
  },
  { key: "endTime", label: "Bitiş saati", aliases: ["bitiş", "bitiş saati", "end"] },
  { key: "duration", label: "Süre (dakika)", aliases: ["süre", "dakika", "süre dk", "duration"] },
  { key: "doctor", label: "Hekim", aliases: ["hekim", "doktor", "dr", "hekim adı", "doctor"] },
  { key: "unit", label: "Ünit / koltuk", aliases: ["ünit", "unit", "koltuk", "oda"] },
  { key: "title", label: "İşlem", aliases: ["işlem", "tedavi", "randevu türü", "konu", "tür"] },
  { key: "notes", label: "Not", aliases: ["not", "notlar", "açıklama"] },
  { key: "status", label: "Durum", aliases: ["durum", "status"] },
]

export type Mapping = Record<string, number | null>

const take = (row: string[], m: Mapping, key: string, max: number) => {
  const i = m[key]
  return i === null || i === undefined ? undefined : row[i]?.trim().slice(0, max) || undefined
}

/** A row the browser already knows is unusable (unreadable date, no name). */
export type LocalProblem = { code: string; field?: string }

export function splitName(full: string) {
  const parts = full.trim().split(/\s+/)
  if (parts.length < 2) return null
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1)! }
}

export function toPatientRow(row: string[], m: Mapping): ImportPatientRow | LocalProblem {
  let firstName = take(row, m, "firstName", 200)
  let lastName = take(row, m, "lastName", 200)
  const full = take(row, m, "fullName", 400)
  if ((!firstName || !lastName) && full) {
    const split = splitName(full)
    if (!split) return { code: "LOCAL_NAME", field: "firstName" }
    firstName = split.firstName.slice(0, 200)
    lastName = split.lastName.slice(0, 200)
  }
  if (!firstName || !lastName) return { code: "LOCAL_NAME", field: "firstName" }
  const birthRaw = take(row, m, "birthDate", 40)
  const birth = birthRaw ? parseDateTime(birthRaw) : null
  if (birthRaw && !birth) return { code: "LOCAL_BIRTH_DATE", field: "birthDate" }
  const nationalId = take(row, m, "nationalId", 20)?.replace(/\D/g, "")
  const genderRaw = take(row, m, "gender", 20)
  return {
    ref: take(row, m, "ref", 64),
    firstName,
    lastName,
    phone: take(row, m, "phone", 64),
    email: take(row, m, "email", 254)?.toLowerCase(),
    birthDate: birth?.date,
    gender: genderRaw ? parseGender(genderRaw) : undefined,
    nationalId: nationalId || undefined,
    address: take(row, m, "address", 500),
    source: take(row, m, "source", 50),
    notes: take(row, m, "notes", 5000),
  }
}

export type AppointmentContext = {
  /** Value in the doctor column → membership id ("" = no doctor). */
  doctors: Record<string, string>
  /** Value in the unit column → unit id; `defaultUnit` when there is none. */
  units: Record<string, string>
  defaultUnit: string
}

export function toAppointmentRow(
  row: string[],
  m: Mapping,
  ctx: AppointmentContext,
): ImportAppointmentRow | LocalProblem {
  const dateRaw = take(row, m, "date", 60)
  const parsed = dateRaw ? parseDateTime(dateRaw) : null
  if (!parsed) return { code: "LOCAL_DATE", field: "date" }
  const timeRaw = take(row, m, "time", 20)
  const start = (timeRaw ? parseTime(timeRaw) : null) ?? parsed.time
  if (!start) return { code: "LOCAL_TIME", field: "time" }
  const endRaw = take(row, m, "endTime", 20)
  const endFromDate = endRaw ? parseDateTime(endRaw)?.time : null
  const end = endRaw ? (parseTime(endRaw) ?? endFromDate ?? null) : null
  const durationRaw = take(row, m, "duration", 20)
  const duration =
    (durationRaw ? parseDuration(durationRaw) : null) ??
    (end ? minutesBetween(start, end) : null) ??
    30
  const patientRef = take(row, m, "patientRef", 64)
  const patientName = take(row, m, "patientName", 400)
  const patientPhone = take(row, m, "patientPhone", 64)
  if (!patientRef && !patientName && !patientPhone)
    return { code: "LOCAL_PATIENT", field: "patient" }
  const doctorRaw = take(row, m, "doctor", 200) ?? ""
  const unitRaw = take(row, m, "unit", 200) ?? ""
  const statusRaw = take(row, m, "status", 60)
  return {
    patientRef,
    patientName,
    patientPhone,
    start: `${parsed.date}T${start}`,
    durationMinutes: Math.min(720, Math.max(5, duration)),
    doctorId: ctx.doctors[doctorRaw] || undefined,
    unitId: ctx.units[unitRaw] || ctx.defaultUnit,
    title: take(row, m, "title", 200),
    notes: take(row, m, "notes", 2000),
    status: statusRaw ? parseStatus(statusRaw) : undefined,
  }
}

export const isProblem = (r: object): r is LocalProblem => "code" in r

const PROBLEMS: Record<string, string> = {
  LOCAL_NAME: "Ad ve soyad yok (tek kelimelik isim de olmaz)",
  LOCAL_BIRTH_DATE: "Doğum tarihi okunamadı",
  LOCAL_DATE: "Tarih okunamadı",
  LOCAL_TIME: "Saat yok ya da okunamadı",
  LOCAL_PATIENT: "Hasta no, ad ya da telefon yok",
  INVALID_PHONE: "Telefon numarası geçersiz",
  INVALID_FIRST_NAME: "Ad geçersiz",
  INVALID_LAST_NAME: "Soyad geçersiz",
  INVALID_EMAIL: "E-posta geçersiz",
  INVALID_BIRTH_DATE: "Doğum tarihi geçersiz",
  INVALID_NATIONAL_ID: "TC kimlik no 11 haneli olmalı",
  INVALID_GENDER: "Cinsiyet okunamadı",
  NATIONAL_ID_EXISTS: "Bu TC kimlik no başka bir hastada kayıtlı",
  PATIENT_NOT_FOUND:
    "Hasta bulunamadı (önce hastaları aktarın ya da eksik hastaları oluşturmayı seçin)",
  INVALID_UNIT: "Ünit bulunamadı ya da pasif",
  INVALID_DOCTOR: "Hekim bulunamadı ya da pasif",
}

const DUPLICATES: Record<string, string> = {
  ref: "Aynı hasta no ile zaten kayıtlı",
  national_id: "Aynı TC kimlik no ile zaten kayıtlı",
  phone_name: "Aynı ad ve telefonla zaten kayıtlı",
}

export function describe(r: Pick<ImportRowResult, "status" | "code">, kind: ImportKind): string {
  if (r.status === "duplicate")
    return kind === "appointments"
      ? "Bu hastanın aynı saatte randevusu zaten var"
      : (DUPLICATES[r.code ?? ""] ?? "Zaten kayıtlı")
  return PROBLEMS[r.code ?? ""] ?? "Kaydedilemedi"
}

/** A template with the columns we recognise, for clinics preparing a file by hand. */
export const TEMPLATES: Record<ImportKind, { head: string[]; rows: string[][] }> = {
  patients: {
    head: [
      "Hasta No",
      "Ad",
      "Soyad",
      "Telefon",
      "E-posta",
      "Doğum Tarihi",
      "Cinsiyet",
      "TC Kimlik No",
      "Adres",
      "Not",
    ],
    rows: [["1001", "Ayşe", "Yılmaz", "0532 111 22 33", "", "05.03.1980", "Kadın", "", "", ""]],
  },
  appointments: {
    head: [
      "Hasta No",
      "Hasta",
      "Telefon",
      "Tarih",
      "Saat",
      "Süre",
      "Hekim",
      "İşlem",
      "Durum",
      "Not",
    ],
    rows: [
      [
        "1001",
        "Ayşe Yılmaz",
        "0532 111 22 33",
        "18.10.2026",
        "14:30",
        "45",
        "Dr. Ali Kaya",
        "Dolgu",
        "Geldi",
        "",
      ],
    ],
  },
}
