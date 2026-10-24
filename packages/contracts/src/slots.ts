import type { z } from "zod"
import type { workingHoursSchema } from "./schemas.js"

/** Weekly opening hours, keyed by ISO weekday 1 (Mon) .. 7 (Sun). */
type WorkingHours = z.infer<typeof workingHoursSchema>

/** Opening hours assumed for a branch that has none set: Mon–Sat 09:00–18:00. */
const DEFAULT_HOURS = { open: "09:00", close: "18:00" }

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number]
  return h * 60 + m
}
export const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`

/** Open ranges (minutes of the day) of a branch on an ISO weekday (1 = Monday). */
export function openRanges(hours: WorkingHours, isoWeekday: number) {
  const set = Object.values(hours).some((r) => r?.length)
  const day = set
    ? (hours[String(isoWeekday) as keyof WorkingHours] ?? [])
    : isoWeekday === 7
      ? []
      : [DEFAULT_HOURS]
  return day.map((r) => ({ start: minutes(r.open), end: minutes(r.close) }))
}

/**
 * First day after `day` (YYYY-MM-DD) on which any of the branches is open;
 * Saturday → Monday for a clinic closed on Sundays (K-053). Tomorrow if none is.
 */
export function nextOpenDay(hours: WorkingHours[], day: string): string {
  const base = Date.parse(`${day}T12:00:00Z`)
  for (let n = 1; n <= 7; n++) {
    const next = new Date(base + n * 86_400_000)
    const isoWeekday = next.getUTCDay() || 7
    if (hours.some((h) => openRanges(h, isoWeekday).length)) return next.toISOString().slice(0, 10)
  }
  return new Date(base + 86_400_000).toISOString().slice(0, 10)
}

/**
 * Free start times on one calendar column: every grid step inside the open
 * ranges where `duration` minutes fit without touching a busy interval.
 */
export function freeStarts(input: {
  open: { start: number; end: number }[]
  busy: { start: number; end: number }[]
  step: number
  duration: number
  notBefore?: number
}): number[] {
  const out: number[] = []
  for (const r of input.open)
    for (
      let t = Math.ceil(r.start / input.step) * input.step;
      t + input.duration <= r.end;
      t += input.step
    ) {
      if (input.notBefore !== undefined && t < input.notBefore) continue
      if (input.busy.some((b) => t < b.end && t + input.duration > b.start)) continue
      out.push(t)
    }
  return out
}
