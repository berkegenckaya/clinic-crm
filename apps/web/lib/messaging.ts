"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  MessageAudience,
  MessageChannel,
  MessagePurpose,
  MessageStatus,
  MessageTemplate,
  MessageVars,
  Permission,
} from "@clinic/contracts"
import { api } from "./api"

// İletişim (K-032).

export const MESSAGES_KEY = ["messages"] as const

export const AUDIENCE_LABELS: Record<MessageAudience, { label: string; permission: Permission }> = {
  tomorrow: { label: "Sonraki iş günü", permission: "appointments.read" },
  installments: { label: "Taksitler", permission: "finance.collect" },
  debtors: { label: "Borçlular", permission: "finance.collect" },
  no_show: { label: "Gelmeyenler", permission: "appointments.read" },
  recall: { label: "Kontrol zamanı", permission: "patients.read" },
  birthdays: { label: "Doğum günleri", permission: "patients.read" },
  vaccines: { label: "Aşı zamanı", permission: "clinical.read" },
}

export const AUDIENCE_HINTS: Record<MessageAudience, string> = {
  tomorrow: "Klinik açık olan bir sonraki gün randevusu olan hastalar.",
  installments: "Vadesi 3 gün içinde gelen ya da geçmiş taksitler.",
  debtors: "Bakiyesi borçta olan hastalar.",
  no_show: "Son 14 günde randevusuna gelmeyen ve yeni randevu almamış hastalar.",
  recall: "Son ziyareti 6 aydan eski, ileri tarihli randevusu olmayan hastalar.",
  birthdays: "Bugün ve önümüzdeki 7 gün doğum günü olanlar.",
  vaccines:
    "Sonraki dozu yaklaşan (Klinik ayarları → Aşılar'daki gün sayısı kadar önce) ya da 60 güne kadar geciken aşılar.",
}

export const PURPOSE_LABELS: Record<MessagePurpose, string> = {
  appointment_reminder: "Randevu hatırlatma",
  payment_reminder: "Bakiye hatırlatma",
  installment_reminder: "Taksit hatırlatma",
  no_show: "Gelmeyen hasta",
  recall: "Kontrol çağrısı",
  birthday: "Doğum günü",
  vaccine_due: "Aşı zamanı",
  general: "Genel",
}

export const CHANNEL_LABELS: Record<MessageChannel, string> = { whatsapp: "WhatsApp", sms: "SMS" }

export const STATUS_LABELS: Record<MessageStatus, string> = {
  prepared: "Hazırlandı",
  queued: "Sırada",
  sent: "Gönderildi",
  failed: "Gönderilemedi",
  cancelled: "Vazgeçildi",
}

/** Example values for the template preview. */
export const SAMPLE_VARS: MessageVars = {
  ad: "Ayşe",
  soyad: "Yılmaz",
  klinik: "Kliniğiniz",
  tarih: "17 Ekim Cuma",
  saat: "10:30",
  hekim: "Dr. Mehmet Kaya",
  tutar: "1.250,00 TL",
  hayvan: "Pamuk",
  asi: "Kuduz",
}

export function useTemplates() {
  return useQuery({
    queryKey: [...MESSAGES_KEY, "templates"],
    queryFn: () => api.get<MessageTemplate[]>("/messages/templates"),
  })
}

export function useRefreshMessages() {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: MESSAGES_KEY })
}

export const ago = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 60) return `${Math.max(1, min)} dk önce`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} sa önce`
  return `${Math.round(h / 24)} gün önce`
}
