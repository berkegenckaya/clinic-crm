import { useQuery } from "@tanstack/react-query"
import { labCode, labFlag, type LabPanel, type LabResult, type LabValue } from "@clinic/contracts"
import { api } from "@/lib/api"

// --- lab results (V3b, K-052) ----------------------------------------------------

export const LAB_PANELS_KEY = ["lab-panels"]
export const labResultsKey = (patientId: string) => ["lab-results", patientId]

export function useLabPanels(includeInactive = false) {
  return useQuery({
    queryKey: includeInactive ? [...LAB_PANELS_KEY, "all"] : LAB_PANELS_KEY,
    queryFn: () =>
      api.get<LabPanel[]>(`/lab-panels${includeInactive ? "?includeInactive=true" : ""}`),
  })
}

export function useLabResults(patientId: string) {
  return useQuery({
    queryKey: labResultsKey(patientId),
    queryFn: () => api.get<LabResult[]>(`/patients/${patientId}/lab-results`),
  })
}

/** "24,1", "0,05": up to three decimals, no grouping. */
export const formatLabNumber = (n: number) =>
  n.toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false })

/** "5,5–19,5", "< 10", "> 1,2"; empty when the range is unknown. */
export function refText(p: { refLow: number | null; refHigh: number | null }) {
  if (p.refLow !== null && p.refHigh !== null)
    return `${formatLabNumber(p.refLow)}–${formatLabNumber(p.refHigh)}`
  if (p.refHigh !== null) return `< ${formatLabNumber(p.refHigh)}`
  if (p.refLow !== null) return `> ${formatLabNumber(p.refLow)}`
  return ""
}

/** "24,1" → number; "Negatif" → text; empty → nothing. */
export function parseLabInput(input: string): { value: number | null; text: string | null } {
  const t = input.trim()
  if (!t) return { value: null, text: null }
  const n = t.replace(",", ".")
  return /^-?\d+(\.\d+)?$/.test(n) ? { value: Number(n), text: null } : { value: null, text: t }
}

export const labValueText = (v: { value: number | null; text: string | null }) =>
  v.value !== null ? formatLabNumber(v.value) : (v.text ?? "")

/** A limit typed in a form: empty = none, malformed = NaN. */
export function parseLimit(input: string): number | null {
  const t = input.trim().replace(",", ".")
  if (!t) return null
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
}

export const limitInput = (n: number | null) => (n === null ? "" : formatLabNumber(n))

/**
 * Results of the same panel, newest first. A panel is followed by id, so a
 * renamed panel stays one group; results without a panel group by name.
 */
export type LabGroup = { key: string; name: string; results: LabResult[] }

export function labGroups(results: LabResult[]): LabGroup[] {
  const groups = new Map<string, LabGroup>()
  for (const r of results) {
    const key = r.panelId ?? `name:${r.panelName}`
    const g = groups.get(key)
    if (g) g.results.push(r)
    else groups.set(key, { key, name: r.panelName, results: [r] })
  }
  return [...groups.values()]
}

/**
 * Rows of the comparison table: every parameter measured in the group, in
 * the newest result's order, then older ones' extras. Each row carries the
 * newest unit and range it was measured with.
 */
export type LabRow = {
  code: string
  name: string
  unit: string | null
  refLow: number | null
  refHigh: number | null
  /** By result id. */
  cells: Map<string, LabValue>
}

export function labRows(results: LabResult[]): LabRow[] {
  const rows = new Map<string, LabRow>()
  for (const r of results)
    for (const v of r.values) {
      const key = labCode(v.code)
      let row = rows.get(key)
      if (!row) {
        row = { ...v, cells: new Map() }
        rows.set(key, row)
      }
      if (!row.cells.has(r.id)) row.cells.set(r.id, v)
    }
  return [...rows.values()]
}

export const outOfRange = (values: LabValue[]) => values.filter((v) => labFlag(v)).length
