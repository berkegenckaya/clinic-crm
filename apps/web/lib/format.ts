import type { ClinicRole } from "@clinic/contracts"

const dateFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" })
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" })
const monthFmt = new Intl.DateTimeFormat("tr-TR", { month: "short" })

export const formatDate = (iso: string | null | undefined) =>
  iso ? dateFmt.format(new Date(iso)) : "—"
export const formatDateTime = (iso: string) => dateTimeFmt.format(new Date(iso))
/** "2026-05" → "May" */
export const formatMonth = (ym: string) => monthFmt.format(new Date(`${ym}-01T12:00:00`))
export const formatNumber = (n: number) => n.toLocaleString("tr-TR")

/** "+905321234567" → "0532 123 45 67"; foreign numbers stay as stored. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "—"
  const m = /^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(e164)
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((p) => p && !p.endsWith("."))
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase("tr-TR"))
    .join("")
}

export const ROLE_LABELS: Record<ClinicRole, string> = {
  owner: "Klinik sahibi",
  admin: "Yönetici",
  doctor: "Hekim",
  assistant: "Asistan / Sekreter",
  accountant: "Muhasebe",
}

export const GENDER_LABELS = { female: "Kadın", male: "Erkek", other: "Diğer" } as const

export const SOURCE_LABELS: Record<string, string> = {
  walk_in: "Kliniğe gelen",
  referral: "Tavsiye",
  instagram: "Instagram",
  google: "Google",
  website: "Web sitesi",
  other: "Diğer",
}

export function daysUntil(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000))
}
