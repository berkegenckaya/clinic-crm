/**
 * Treatments this browser used last, for the one-click buttons under the
 * chart. Per viewer convenience only; storage may be unavailable.
 */
const KEY = "clinic-crm.recent-treatments"
const MAX = 6

export function recentTreatmentIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []
  } catch {
    return []
  }
}

export function rememberTreatment(id: string) {
  try {
    const next = [id, ...recentTreatmentIds().filter((x) => x !== id)].slice(0, MAX)
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode or blocked storage: the buttons fall back to defaults.
  }
}
