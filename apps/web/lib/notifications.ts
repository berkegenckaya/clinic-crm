import type { NotificationKind } from "@clinic/contracts"
import { formatMoney } from "./clinical"
import { formatDate } from "./format"

// In-app notifications (K-025): computed by the API, rendered here.

export type NotificationState = "new" | "read" | "snoozed"

export type AppNotification = {
  key: string
  kind: NotificationKind
  severity: "high" | "normal" | "info"
  at: string
  patient: {
    id: string
    fileNo: number
    firstName: string
    lastName: string
    phoneE164: string | null
  } | null
  data: Record<string, unknown>
  state: NotificationState
  snoozedUntil: string | null
}

export type NotificationList = { unread: number; items: AppNotification[] }

export const NOTIFICATIONS_KEY = ["notifications"] as const

export const KIND_GROUPS = {
  installments: { label: "Taksitler", kinds: ["installment_overdue", "installment_due"] },
  appointments: {
    label: "Randevular",
    kinds: ["appointments_today", "appointments_tomorrow", "appointment_no_show"],
  },
  treatments: { label: "Bekleyen tedaviler", kinds: ["treatment_waiting"] },
  stock: { label: "Stok", kinds: ["stock_low"] },
} as const satisfies Record<string, { label: string; kinds: readonly NotificationKind[] }>
export type KindGroup = keyof typeof KIND_GROUPS

const day = (d: unknown) => formatDate(`${String(d)}T12:00:00`)
const daysAgo = (iso: unknown) =>
  Math.max(0, Math.floor((Date.now() - new Date(String(iso)).getTime()) / 86_400_000))
const name = (n: AppNotification) =>
  n.patient ? `${n.patient.firstName} ${n.patient.lastName}` : ""

/** Turkish title, detail line and target of a notification. */
export function describe(n: AppNotification): { title: string; detail: string; href: string } {
  const d = n.data
  const patient = n.patient ? `/patients/${n.patient.id}` : ""
  switch (n.kind) {
    case "installment_overdue":
      return {
        title: `${name(n)} · taksit gecikti`,
        detail: `${d.seq}/${d.count}. taksit, vade ${day(d.dueDate)} · kalan ${formatMoney(Number(d.left))}`,
        href: `${patient}?tab=finance`,
      }
    case "installment_due":
      return {
        title: `${name(n)} · taksit vadesi yaklaşıyor`,
        detail: `${d.seq}/${d.count}. taksit, vade ${day(d.dueDate)} · ${formatMoney(Number(d.left))}`,
        href: `${patient}?tab=finance`,
      }
    case "appointments_today":
      return {
        title: `Bugün ${d.count} randevu`,
        detail: `İlki ${new Date(String(d.first)).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`,
        href: `/appointments?view=day&date=${d.date}`,
      }
    case "appointments_tomorrow":
      return {
        title: `Yarın ${d.count} randevu`,
        detail: "Hastaları hatırlatmak için listeye göz atın",
        href: `/appointments?view=day&date=${d.date}`,
      }
    case "appointment_no_show":
      return {
        title: `${name(n)} · randevuya gelmedi`,
        detail: `${formatDate(String(d.startsAt))} · yeni randevu verilmedi`,
        href: `${patient}?tab=appointments`,
      }
    case "treatment_waiting":
      return {
        title: `${name(n)} · tedavisi bekliyor`,
        detail: `${d.planName}: ${d.count} tedavi, ${formatMoney(Number(d.total))} · ${daysAgo(d.since)} gündür işlem yok, randevu yok`,
        href: `${patient}?tab=treatment`,
      }
    case "stock_low":
      return {
        title: `${d.name} · ${Number(d.stock) <= 0 ? "stokta kalmadı" : "stok azaldı"}`,
        detail: `Kalan ${Number(d.stock).toLocaleString("tr-TR")} ${d.unit} · kritik seviye ${Number(d.minStock).toLocaleString("tr-TR")}`,
        href: "/inventory?filter=low",
      }
  }
}

export const SEVERITY_DOT: Record<AppNotification["severity"], string> = {
  high: "bg-destructive",
  normal: "bg-chart-3",
  info: "bg-primary",
}
