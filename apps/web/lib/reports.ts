"use client"

import { useQuery } from "@tanstack/react-query"
import type { ReportKind } from "@clinic/contracts"
import { api, qs } from "./api"

export const REPORT_TABS: Record<ReportKind, string> = {
  overview: "Genel",
  doctors: "Hekimler",
  treatments: "Tedaviler",
  appointments: "Randevular",
  patients: "Hastalar",
}

export const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]

export const AGE_GROUPS = ["0-17", "18-29", "30-44", "45-64", "65+"]

/** Example questions for "AI'a sor" on the reports page. */
export const REPORT_QUESTIONS = [
  "Bu ay geçen aya göre nasıl gidiyoruz?",
  "En çok kazandıran 5 tedavi hangisi?",
  "Hangi gün ve saatler en yoğun?",
  "Hekimlerin teklif kabul oranları nasıl?",
]

/** One report for a period; cached per kind and range. */
export function useReport<T>(path: string, range: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: ["reports", path, range.from, range.to],
    queryFn: () => api.get<T>(`/reports/${path}${qs({ from: range.from, to: range.to })}`),
    enabled,
  })
}

/** Share of a whole as a whole percent; null when there is nothing to divide. */
export const percent = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : null

export const percentText = (p: number | null) => (p === null ? "—" : `%${p}`)

/** "5 Eki" for a day bucket, "Eki 2026" for a month bucket. */
export function bucketLabel(key: string) {
  const d = new Date(`${key.length === 7 ? `${key}-01` : key}T12:00:00`)
  return key.length === 7
    ? d.toLocaleDateString("tr-TR", { month: "short", year: "numeric" })
    : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short" })
}
