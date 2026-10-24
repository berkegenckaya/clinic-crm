import { z } from "zod"
import type { ClinicVertical } from "./vertical.js"

// --- messaging (K-032) ------------------------------------------------------
// Reminders and messages to patients. Without a provider account the member
// sends each message from WhatsApp or the phone (wa.me / sms: link) and the
// app keeps the log; a provider (SMS, WhatsApp Business) plugs in later
// behind the same API.

export const MESSAGE_CHANNELS = ["whatsapp", "sms"] as const
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number]
export const MESSAGE_PURPOSES = [
  "appointment_reminder",
  "payment_reminder",
  "installment_reminder",
  "no_show",
  "recall",
  "birthday",
  "vaccine_due",
  "general",
] as const
export type MessagePurpose = (typeof MESSAGE_PURPOSES)[number]
export const MESSAGE_STATUSES = ["prepared", "queued", "sent", "failed", "cancelled"] as const
export type MessageStatus = (typeof MESSAGE_STATUSES)[number]

/** Who a list is for; each maps to one purpose. */
export const MESSAGE_AUDIENCES = [
  "tomorrow",
  "debtors",
  "installments",
  "no_show",
  "recall",
  "birthdays",
  "vaccines",
] as const
export type MessageAudience = (typeof MESSAGE_AUDIENCES)[number]

export const AUDIENCE_PURPOSE: Record<MessageAudience, MessagePurpose> = {
  tomorrow: "appointment_reminder",
  debtors: "payment_reminder",
  installments: "installment_reminder",
  no_show: "no_show",
  recall: "recall",
  birthdays: "birthday",
  vaccines: "vaccine_due",
}

/** Lists only some kinds of clinic have (K-044); the others are everywhere. */
export const AUDIENCE_VERTICALS: Partial<Record<MessageAudience, ClinicVertical[]>> = {
  vaccines: ["vet"],
}

/**
 * Commercial messages (İYS): only to patients who gave marketing consent.
 * Reminders about their own appointment or account are informational, and so
 * is the due date of a vaccine series the clinic started (K-046).
 */
export const COMMERCIAL_PURPOSES: ReadonlySet<MessagePurpose> = new Set(["recall", "birthday"])

/**
 * Lists about someone who should come back (V2.1): after a reminder, a row
 * that is still open is listed again once `repeatDays` passed, up to
 * `maxCount` reminders; then it counts as "no answer".
 */
export const REPEAT_AUDIENCES: ReadonlySet<MessageAudience> = new Set([
  "no_show",
  "recall",
  "vaccines",
])
export const REMINDER_REPEAT_DAYS = 7
export const REMINDER_MAX_COUNT = 2
export const REMINDER_STATES = [
  "pending",
  "reminded",
  "remind_again",
  "scheduled",
  "gave_up",
] as const
export type ReminderState = (typeof REMINDER_STATES)[number]

export function reminderRule(settings: { reminderRepeatDays?: number; reminderMaxCount?: number }) {
  return {
    repeatDays: settings.reminderRepeatDays ?? REMINDER_REPEAT_DAYS,
    maxCount: settings.reminderMaxCount ?? REMINDER_MAX_COUNT,
  }
}

/** Where a row stands after its reminders; `scheduled` wins (an appointment is booked). */
export function reminderState(
  row: { count: number; lastAt: string | null; scheduled?: boolean },
  rule: { repeatDays: number; maxCount: number },
  now = Date.now(),
): ReminderState {
  if (row.scheduled) return "scheduled"
  if (!row.count || !row.lastAt) return "pending"
  if (now - Date.parse(row.lastAt) < rule.repeatDays * 86_400_000) return "reminded"
  return row.count >= rule.maxCount ? "gave_up" : "remind_again"
}

/** Placeholders a template may use; the values come with each recipient. */
export const MESSAGE_VARIABLES = {
  ad: "Hastanın adı",
  soyad: "Hastanın soyadı",
  klinik: "Klinik adı",
  tarih: "Randevu / vade tarihi",
  saat: "Randevu saati",
  hekim: "Hekim",
  tutar: "Borç / taksit tutarı",
  hayvan: "Hayvanın adı (veteriner)",
  asi: "Aşı (veteriner)",
} as const
export type MessageVariable = keyof typeof MESSAGE_VARIABLES
export type MessageVars = Partial<Record<MessageVariable, string>>

/**
 * In veterinary clinics {ad} {soyad} are the owner's (an organisation's name
 * fills {ad}) and {hayvan} is the animal (K-046).
 */
export const VET_VARIABLE_LABELS: Partial<Record<MessageVariable, string>> = {
  ad: "Sahibin adı (kurumda kurum adı)",
  soyad: "Sahibin soyadı",
}

/** Fills {ad}, {tarih} …; an unknown or empty placeholder becomes "". */
export function renderMessage(body: string, vars: MessageVars): string {
  return body
    .replace(/\{([a-zçğıöşü]+)\}/g, (_, k: string) => vars[k as MessageVariable] ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.!?])/g, "$1")
    .trim()
}

export const DEFAULT_MESSAGE_TEMPLATES: ReadonlyArray<{
  purpose: MessagePurpose
  name: string
  body: string
}> = [
  {
    purpose: "appointment_reminder",
    name: "Randevu hatırlatma",
    body: "Sayın {ad} {soyad}, {tarih} saat {saat} randevunuzu hatırlatırız. Gelemeyecekseniz lütfen bize bildirin. {klinik}",
  },
  {
    purpose: "payment_reminder",
    name: "Bakiye hatırlatma",
    body: "Sayın {ad} {soyad}, {klinik} hesabınızda {tutar} ödenmemiş bakiye bulunmaktadır. Bilgilerinize sunarız.",
  },
  {
    purpose: "installment_reminder",
    name: "Taksit hatırlatma",
    body: "Sayın {ad} {soyad}, {tarih} vadeli {tutar} taksit ödemenizi hatırlatırız. {klinik}",
  },
  {
    purpose: "no_show",
    name: "Gelmeyen hasta",
    body: "Sayın {ad} {soyad}, {tarih} tarihli randevunuza gelemediğinizi gördük. Yeni randevu için bize yazabilirsiniz. {klinik}",
  },
  {
    purpose: "recall",
    name: "Kontrol zamanı",
    body: "Sayın {ad} {soyad}, son ziyaretinizin üzerinden 6 ay geçti. Kontrol randevusu için bize yazabilirsiniz. {klinik}",
  },
  {
    purpose: "birthday",
    name: "Doğum günü",
    body: "Sevgili {ad}, doğum gününüzü kutlar, sağlıklı gülüşler dileriz. {klinik}",
  },
]

/** Veterinary texts speak to the owner about the animal (K-046). */
export const DEFAULT_VET_MESSAGE_TEMPLATES: typeof DEFAULT_MESSAGE_TEMPLATES = [
  {
    purpose: "appointment_reminder",
    name: "Randevu hatırlatma",
    body: "Sayın {ad} {soyad}, {hayvan} için {tarih} saat {saat} randevunuzu hatırlatırız. Gelemeyecekseniz lütfen bize bildirin. {klinik}",
  },
  {
    purpose: "vaccine_due",
    name: "Aşı zamanı",
    body: "Sayın {ad} {soyad}, {hayvan} için {asi} aşısının zamanı {tarih}. Randevu için bize yazabilirsiniz. {klinik}",
  },
  {
    purpose: "payment_reminder",
    name: "Bakiye hatırlatma",
    body: "Sayın {ad} {soyad}, {klinik} hesabınızda {tutar} ödenmemiş bakiye bulunmaktadır. Bilgilerinize sunarız.",
  },
  {
    purpose: "installment_reminder",
    name: "Taksit hatırlatma",
    body: "Sayın {ad} {soyad}, {tarih} vadeli {tutar} taksit ödemenizi hatırlatırız. {klinik}",
  },
  {
    purpose: "no_show",
    name: "Gelmeyen randevu",
    body: "Sayın {ad} {soyad}, {hayvan} için {tarih} tarihli randevunuza gelemediğinizi gördük. Yeni randevu için bize yazabilirsiniz. {klinik}",
  },
  {
    purpose: "recall",
    name: "Kontrol zamanı",
    body: "Sayın {ad} {soyad}, {hayvan} için son ziyaretinizin üzerinden 6 ay geçti. Kontrol randevusu için bize yazabilirsiniz. {klinik}",
  },
  {
    purpose: "birthday",
    name: "Doğum günü",
    body: "Sevgili {ad}, {hayvan} bugün bir yaş daha büyüyor; nice sağlıklı yıllara! {klinik}",
  },
]

export const defaultTemplatesFor = (vertical: ClinicVertical) =>
  vertical === "vet" ? DEFAULT_VET_MESSAGE_TEMPLATES : DEFAULT_MESSAGE_TEMPLATES

const body = z.string().trim().min(1).max(1000)

export const messageTemplateSchema = z.object({
  purpose: z.enum(MESSAGE_PURPOSES),
  name: z.string().trim().min(1).max(100),
  channel: z.enum(MESSAGE_CHANNELS).default("whatsapp"),
  body,
})
export const updateMessageTemplateSchema = messageTemplateSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })

export const messageAudienceSchema = z.object({ audience: z.enum(MESSAGE_AUDIENCES) })

/** Messages written for one or more patients (each text final, after the member's edits). */
export const sendMessagesSchema = z.object({
  purpose: z.enum(MESSAGE_PURPOSES),
  channel: z.enum(MESSAGE_CHANNELS),
  templateId: z.uuid().optional(),
  messages: z
    .array(z.object({ patientId: z.uuid(), body, relatedId: z.uuid().optional() }))
    .min(1)
    .max(200),
})
export const updateMessageSchema = z.object({ status: z.enum(["sent", "cancelled", "failed"]) })
export const listMessagesSchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  patientId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(300),
})

export type MessageTemplateInput = z.infer<typeof messageTemplateSchema>
export type UpdateMessageTemplateInput = z.infer<typeof updateMessageTemplateSchema>
export type MessageAudienceInput = z.infer<typeof messageAudienceSchema>
export type SendMessagesInput = z.infer<typeof sendMessagesSchema>
export type UpdateMessageInput = z.infer<typeof updateMessageSchema>
export type ListMessagesInput = z.infer<typeof listMessagesSchema>

export type MessageTemplate = {
  id: string
  purpose: MessagePurpose
  name: string
  channel: MessageChannel
  body: string
  isActive: boolean
}

export type AudienceRow = {
  patient: { id: string; fileNo: number; firstName: string; lastName: string }
  phoneE164: string | null
  /** For dedupe: the appointment / instalment / no-show this is about. */
  relatedId: string | null
  /** What the list is about, in Turkish, for the row ("Yarın 10:30 · Dr. Ayşe"). */
  detail: string
  vars: MessageVars
  /** Veterinary: the animal's owner, shown next to the animal (K-046). */
  owner?: string | null
  /** Marketing consent (İYS); required for commercial purposes. */
  consent: boolean
  /** A message for this related record (or, without one, in 7 days) already sent/prepared. */
  lastMessageAt: string | null
  /** Messages counted for `lastMessageAt`. */
  reminderCount: number
  /** Repeat rule (V2.1) for no-show, recall and vaccine lists; otherwise pending/reminded. */
  reminderState: ReminderState
}

export type MessageAudienceResult = {
  audience: MessageAudience
  /** "tomorrow" list: the next working day it covers (YYYY-MM-DD, K-053). */
  day?: string
  purpose: MessagePurpose
  commercial: boolean
  rows: AudienceRow[]
}

export type MessageRecord = {
  id: string
  patient: { id: string; fileNo: number; firstName: string; lastName: string }
  purpose: MessagePurpose
  channel: MessageChannel
  toPhone: string
  body: string
  provider: string
  status: MessageStatus
  error: string | null
  relatedId: string | null
  sentAt: string | null
  memberName: string | null
  createdAt: string
  /** Manual sending: where the member opens the message. */
  link: string | null
}

export type MessagingStatus = {
  /** "manual" until a provider is configured. */
  provider: string
  channels: MessageChannel[]
  /** SMS goes out through the clinic's own provider account (K-041); WhatsApp stays manual. */
  sms: { provider: SmsProvider | "manual"; enabled: boolean }
}

// --- SMS provider (K-041) -----------------------------------------------------
export const SMS_PROVIDERS = ["netgsm"] as const
export type SmsProvider = (typeof SMS_PROVIDERS)[number]

/** The clinic's SMS account. The password is write-only: omit it to keep the saved one. */
export const smsSettingsSchema = z.object({
  provider: z.enum(SMS_PROVIDERS),
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128).optional(),
  /** Sender name (başlık) as approved by the provider; no spaces. */
  header: z
    .string()
    .trim()
    .min(2)
    .max(11)
    .regex(/^[\p{L}\p{N}.-]+$/u, "Başlıkta boşluk ve özel karakter olamaz"),
  enabled: z.boolean(),
})
export const testSmsSchema = z.object({ phone: z.string().trim().min(10).max(20) })
export type SmsSettingsInput = z.infer<typeof smsSettingsSchema>
export type TestSmsInput = z.infer<typeof testSmsSchema>

export type SmsSettings = {
  provider: SmsProvider
  username: string
  header: string
  enabled: boolean
  hasPassword: true
  verifiedAt: string | null
  /** Provider error code of the last failure (e.g. "30" wrong credentials, "40" unknown header). */
  lastError: string | null
} | null

/** Opens the message in WhatsApp or the phone's SMS app, text filled in. */
export function messageLink(channel: MessageChannel, phoneE164: string, text: string) {
  const digits = phoneE164.replace(/\D/g, "")
  return channel === "whatsapp"
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `sms:${phoneE164}?&body=${encodeURIComponent(text)}`
}
