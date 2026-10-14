import type { AppointmentStatus, WorkingHours } from "./types"

// Calendar math in the browser's local time. Clinics are in Türkiye (fixed
// UTC+3); a clinic-timezone aware grid is in docs/BACKLOG.md.

export const DAY_MS = 86_400_000

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const addMinutes = (d: Date, n: number) => new Date(d.getTime() + n * 60_000)
/** Monday of the week (Turkish weeks start on Monday). */
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7))
export const isSameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime()
/** Minutes since local midnight. */
export const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes()

/** "2026-10-14" in local time (URL parameter). */
export const toDateParam = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
export function fromDateParam(s: string | null): Date {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : startOfDay(new Date())
}

export const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
export const parseHhmm = (s: string) => {
  const [h, m] = s.split(":").map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}
export const timeOf = (iso: string) => hhmm(minutesOfDay(new Date(iso)))

const dayTitleFmt = new Intl.DateTimeFormat("tr-TR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})
const weekdayShortFmt = new Intl.DateTimeFormat("tr-TR", { weekday: "short" })
const dayMonthFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" })
export const formatDayTitle = (d: Date) => dayTitleFmt.format(d)
export const formatWeekday = (d: Date) => weekdayShortFmt.format(d)
export function formatWeekTitle(monday: Date): string {
  const sunday = addDays(monday, 6)
  return `${dayMonthFmt.format(monday)} – ${dayMonthFmt.format(sunday)} ${sunday.getFullYear()}`
}

/** Visible hours: the union of the given days' opening hours, else 08:00–20:00. */
export function visibleRange(hours: WorkingHours[], days: Date[]): { start: number; end: number } {
  let start = Infinity
  let end = -Infinity
  for (const wh of hours)
    for (const d of days)
      for (const r of wh[String(((d.getDay() + 6) % 7) + 1) as keyof WorkingHours] ?? []) {
        start = Math.min(start, parseHhmm(r.open))
        end = Math.max(end, parseHhmm(r.close))
      }
  if (!Number.isFinite(start) || end <= start) return { start: 8 * 60, end: 20 * 60 }
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 }
}

/**
 * Side-by-side layout for overlapping events in one column: each event gets
 * a lane and the number of lanes in its overlap cluster.
 */
export function layoutLanes<T extends { id: string; startsAt: string; endsAt: string }>(
  events: T[],
): Map<string, { lane: number; lanes: number }> {
  const sorted = [...events].sort(
    (a, b) => a.startsAt.localeCompare(b.startsAt) || b.endsAt.localeCompare(a.endsAt),
  )
  const out = new Map<string, { lane: number; lanes: number }>()
  let cluster: { id: string; lane: number }[] = []
  let laneEnds: string[] = []
  let clusterEnd = ""
  const flush = () => {
    for (const c of cluster) out.set(c.id, { lane: c.lane, lanes: laneEnds.length })
    cluster = []
    laneEnds = []
  }
  for (const e of sorted) {
    if (cluster.length && e.startsAt >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= e.startsAt)
    if (lane === -1) lane = laneEnds.push(e.endsAt) - 1
    else laneEnds[lane] = e.endsAt
    cluster.push({ id: e.id, lane })
    clusterEnd = cluster.length === 1 || e.endsAt > clusterEnd ? e.endsAt : clusterEnd
  }
  flush()
  return out
}

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Planlandı",
  completed: "Tamamlandı",
  cancelled: "İptal",
  no_show: "Gelmedi",
}

/** Event block colors per status, from theme tokens only. */
export const STATUS_STYLES: Record<AppointmentStatus, string> = {
  scheduled: "border-l-primary bg-primary/12 text-foreground hover:bg-primary/18",
  completed: "border-l-chart-2 bg-chart-2/12 text-foreground hover:bg-chart-2/18",
  cancelled: "border-l-muted-foreground/50 bg-muted text-muted-foreground line-through opacity-70",
  no_show: "border-l-destructive bg-destructive/10 text-muted-foreground hover:bg-destructive/15",
}

export const DURATIONS = [15, 20, 30, 45, 60, 90, 120, 180]
