import { z } from "zod"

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
] as const
export type MessageAudience = (typeof MESSAGE_AUDIENCES)[number]

export const AUDIENCE_PURPOSE: Record<MessageAudience, MessagePurpose> = {
  tomorrow: "appointment_reminder",
  debtors: "payment_reminder",
  installments: "installment_reminder",
  no_show: "no_show",
  recall: "recall",
  birthdays: "birthday",
}

/**
 * Commercial messages (İYS): only to patients who gave marketing consent.
 * Reminders about their own appointment or account are informational.
 */
export const COMMERCIAL_PURPOSES: ReadonlySet<MessagePurpose> = new Set(["recall", "birthday"])

/** Placeholders a template may use; the values come with each recipient. */
export const MESSAGE_VARIABLES = {
  ad: "Hastanın adı",
  soyad: "Hastanın soyadı",
  klinik: "Klinik adı",
  tarih: "Randevu / vade tarihi",
  saat: "Randevu saati",
  hekim: "Hekim",
  tutar: "Borç / taksit tutarı",
} as const
export type MessageVariable = keyof typeof MESSAGE_VARIABLES
export type MessageVars = Partial<Record<MessageVariable, string>>

/** Fills {ad}, {tarih} …; an unknown or empty placeholder becomes "". */
export function renderMessage(body: string, vars: MessageVars): string {
  return body
    .replace(/\{([a-zçğıöşü]+)\}/g, (_, k: string) => vars[k as MessageVariable] ?? "")
    .replace(/[ \t]{2,}/g, " ")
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
  /** Marketing consent (İYS); required for commercial purposes. */
  consent: boolean
  /** A message for this related record (or, without one, in 7 days) already sent/prepared. */
  lastMessageAt: string | null
}

export type MessageAudienceResult = {
  audience: MessageAudience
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
