"use client"

import { unzipSync } from "fflate"

// Rakipten içe aktarma (K-036): reading CSV / Excel in the browser and
// turning cells into the shapes the API accepts. Nothing here talks to the API.

export type Table = { headers: string[]; rows: string[][] }

/** UTF-8 when valid, otherwise Windows-1254 (Turkish Excel's "CSV" default). */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "")
  } catch {
    return new TextDecoder("windows-1254").decode(bytes)
  }
}

/** RFC 4180 with the separator guessed from the first line (; , or tab). */
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? ""
  const sep = [";", "\t", ","].sort((a, b) => first.split(b).length - first.split(a).length)[0]!
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === "") quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else cell += c
  }
  if (cell !== "" || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml")

/** Column letters → 0-based index ("AB" → 27). */
const colIndex = (ref: string) =>
  [...ref.replace(/\d+/g, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1

/** The first worksheet of an .xlsx file. Dates come out as Excel serial numbers. */
export function parseXlsx(bytes: Uint8Array): string[][] {
  const files = unzipSync(bytes, {
    filter: (f) =>
      f.name === "xl/workbook.xml" ||
      f.name === "xl/_rels/workbook.xml.rels" ||
      f.name === "xl/sharedStrings.xml" ||
      f.name.startsWith("xl/worksheets/"),
  })
  const text = (name: string) => (files[name] ? new TextDecoder().decode(files[name]) : null)
  const shared = [...xml(text("xl/sharedStrings.xml") ?? "<sst/>").getElementsByTagName("si")].map(
    (si) => [...si.getElementsByTagName("t")].map((t) => t.textContent ?? "").join(""),
  )
  // The first sheet in workbook order, through its relationship id.
  let sheetPath = "xl/worksheets/sheet1.xml"
  const wb = text("xl/workbook.xml")
  const rels = text("xl/_rels/workbook.xml.rels")
  if (wb && rels) {
    const rid = xml(wb).getElementsByTagName("sheet")[0]?.getAttribute("r:id")
    const target = [...xml(rels).getElementsByTagName("Relationship")]
      .find((r) => r.getAttribute("Id") === rid)
      ?.getAttribute("Target")
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`
  }
  const sheet = text(sheetPath)
  if (!sheet) throw new Error("NO_SHEET")
  const rows: string[][] = []
  for (const r of xml(sheet).getElementsByTagName("row")) {
    const row: string[] = []
    for (const c of r.getElementsByTagName("c")) {
      const i = colIndex(c.getAttribute("r") ?? "A")
      const type = c.getAttribute("t")
      const v = c.getElementsByTagName("v")[0]?.textContent ?? ""
      row[i] =
        type === "s"
          ? (shared[Number(v)] ?? "")
          : type === "inlineStr"
            ? [...c.getElementsByTagName("t")].map((t) => t.textContent ?? "").join("")
            : v
    }
    rows.push(Array.from(row, (x) => x ?? ""))
  }
  return rows
}

export class ImportFileError extends Error {}

export async function readTable(file: File): Promise<Table> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const name = file.name.toLowerCase()
  let rows: string[][]
  if (name.endsWith(".xlsx")) {
    try {
      rows = parseXlsx(bytes)
    } catch {
      throw new ImportFileError("Excel dosyası okunamadı. Dosyayı Excel'de açıp yeniden kaydedin.")
    }
  } else if (name.endsWith(".xls")) {
    throw new ImportFileError(
      'Eski Excel biçimi (.xls) okunamıyor. Excel\'de "Farklı kaydet → Excel Çalışma Kitabı (.xlsx)" ya da CSV seçin.',
    )
  } else rows = parseCsv(decode(bytes))
  rows = rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""))
  if (rows.length < 2) throw new ImportFileError("Dosyada başlık satırı ve en az bir kayıt olmalı.")
  const width = Math.max(...rows.map((r) => r.length))
  const headers = Array.from({ length: width }, (_, i) => rows[0]![i] || `Sütun ${i + 1}`)
  return {
    headers,
    rows: rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")),
  }
}

// --- column matching ----------------------------------------------------------

/** Lower case, no Turkish letters or punctuation: "Doğum Tarihi" → "dogumtarihi". */
export const norm = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c]!)
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "")

export type FieldDef = { key: string; label: string; aliases: string[]; required?: boolean }

/** Picks a column for each field by header name; each column is used once. */
export function autoMap(headers: string[], fields: FieldDef[]): Record<string, number | null> {
  const used = new Set<number>()
  const out: Record<string, number | null> = {}
  const hs = headers.map(norm)
  for (const f of fields) {
    const aliases = f.aliases.map(norm)
    let i = hs.findIndex((h, j) => !used.has(j) && aliases.includes(h))
    if (i < 0)
      i = hs.findIndex((h, j) => !used.has(j) && aliases.some((a) => a.length > 3 && h.includes(a)))
    out[f.key] = i >= 0 ? i : null
    if (i >= 0) used.add(i)
  }
  return out
}

// --- value converters ----------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0")

/** Excel serial day (1900 system) → "YYYY-MM-DD" and the time of day. */
function fromSerial(n: number): { date: string; time: string } {
  const ms = Math.round((n - 25569) * 86_400_000)
  const d = new Date(ms)
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  }
}

const validDay = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/**
 * "05.03.1980", "5/3/1980", "1980-03-05", "05.03.80", Excel serials, with an
 * optional time after it. Day first (Turkish order). Null when unreadable.
 */
export function parseDateTime(raw: string): { date: string; time: string | null } | null {
  const s = raw.trim()
  if (!s) return null
  if (/^\d+(\.\d+)?$/.test(s) && Number(s) > 1000 && Number(s) < 100000) {
    const r = fromSerial(Number(s))
    return { date: r.date, time: s.includes(".") ? r.time : null }
  }
  let y: number, m: number, d: number
  let rest: string
  let match = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(.*)$/.exec(s)
  if (match) {
    ;[y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
    rest = match[4]!
  } else if ((match = /^(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})(.*)$/.exec(s))) {
    ;[d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
    if (y < 100) y += y > (new Date().getFullYear() % 100) + 1 ? 1900 : 2000
    rest = match[4]!
  } else return null
  if (!validDay(y, m, d)) return null
  const time = parseTime(rest.replace(/^[T\s]+/, ""))
  return { date: `${y}-${pad(m)}-${pad(d)}`, time }
}

/** "14:30", "14.30", "9:05:00", Excel day fractions (0.604…) → "HH:MM". */
export function parseTime(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  if (/^0?\.\d+$/.test(s)) {
    const mins = Math.round(Number(s) * 1440)
    return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`
  }
  const m = /^(\d{1,2})[:.](\d{2})/.exec(s)
  if (!m) return null
  const [h, min] = [Number(m[1]), Number(m[2])]
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null
}

export function parseGender(raw: string): "female" | "male" | undefined {
  const s = norm(raw)
  if (["k", "kadin", "bayan", "f", "female", "kiz"].includes(s)) return "female"
  if (["e", "erkek", "bay", "m", "male"].includes(s)) return "male"
  return undefined
}

/** Old program's status words → appointment status; unknown → let the API decide. */
export function parseStatus(raw: string) {
  const s = norm(raw)
  if (!s) return undefined
  if (/iptal|cancel/.test(s)) return "cancelled" as const
  if (/gelmedi|noshow|katilmadi/.test(s)) return "no_show" as const
  if (/geldi|tamam|bitti|completed|done|yapildi/.test(s)) return "completed" as const
  if (/bekl|planl|scheduled|onay/.test(s)) return "scheduled" as const
  return undefined
}

/** Minutes from "45", "45 dk", "1:30", or between two times. */
export function parseDuration(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  const hm = /^(\d{1,2})[:.](\d{2})$/.exec(s)
  if (hm) return Number(hm[1]) * 60 + Number(hm[2])
  const n = /^(\d{1,3})/.exec(s)
  return n ? Number(n[1]) : null
}

export const minutesBetween = (start: string, end: string) => {
  const [a, b] = [start, end].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
  return b! > a! ? b! - a! : null
}

export function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
