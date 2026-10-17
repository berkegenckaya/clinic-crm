/** Milliseconds the zone is ahead of UTC at `at` (Istanbul: +3 h). */
function offsetMs(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>
  const local = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour!,
    parts.minute!,
    parts.second!,
  )
  return local - at.getTime()
}

/** Midnight of a calendar day ("YYYY-MM-DD") in the clinic's time zone, as an instant. */
export function dayStart(day: string, timeZone: string): Date {
  const guess = new Date(`${day}T00:00:00Z`)
  return new Date(guess.getTime() - offsetMs(guess, timeZone))
}

/** A wall-clock time ("YYYY-MM-DDTHH:mm[:ss]") in the clinic's time zone, as an instant. */
export function localToInstant(local: string, timeZone: string): Date {
  const guess = new Date(`${local.length === 16 ? `${local}:00` : local}Z`)
  return new Date(guess.getTime() - offsetMs(guess, timeZone))
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)

/** "2026-10-16": the calendar day of an instant in the clinic's time zone. */
export const localDay = (at: Date | string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(at))

/** "09:30" in the clinic's time zone. */
export const localTime = (at: Date | string, timeZone: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    new Date(at),
  )

/** "15 Ekim 2026 Perşembe" — today for the model's prompt. */
export const longDay = (day: string) =>
  new Intl.DateTimeFormat("tr-TR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
  }).format(new Date(`${day}T12:00:00Z`))

/** Kuruş → "1.250,00 TL" for the model. */
export const lira = (kurus: number) =>
  `${(kurus / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`
