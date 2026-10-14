import type { ListExportKind } from "@clinic/contracts"
import { api } from "./api"

type Cell = string | number | null | undefined

/**
 * CSV that Turkish Excel opens correctly by double-click: UTF-8 BOM and ";"
 * as separator (the list separator for the tr-TR locale). Numbers are written
 * with a decimal comma.
 */
export function toCsv(head: string[], rows: Cell[][]): string {
  const cell = (v: Cell) => {
    if (v === null || v === undefined) return ""
    const s = typeof v === "number" ? String(v).replace(".", ",") : v
    // Leading = + - @ would run as a formula in Excel (CSV injection).
    const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s
    return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  return "﻿" + [head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n")
}

export function downloadFile(name: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = Object.assign(document.createElement("a"), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Records the export in the audit log first (K-022), then downloads. */
export async function exportCsv(
  kind: ListExportKind,
  name: string,
  head: string[],
  rows: Cell[][],
) {
  await api.post("/exports", { kind, count: rows.length })
  const date = new Date().toISOString().slice(0, 10)
  downloadFile(`${name}-${date}.csv`, toCsv(head, rows))
}

/** Kuruş → plain number for spreadsheets ("1250,5"). */
export const csvMoney = (kurus: number) => kurus / 100

/** "14.10.2026": Excel reads it as a date and sorts it. */
export const csvDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("tr-TR") : ""
