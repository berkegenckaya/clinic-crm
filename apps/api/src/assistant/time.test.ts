import { describe, expect, it } from "vitest"
import { addDays, dayStart, daysBetween, lira, localTime } from "./time.js"

describe("assistant time helpers", () => {
  it("turns a clinic calendar day into its first instant", () => {
    expect(dayStart("2026-10-15", "Europe/Istanbul").toISOString()).toBe("2026-10-14T21:00:00.000Z")
    expect(dayStart("2026-07-01", "Europe/Berlin").toISOString()).toBe("2026-06-30T22:00:00.000Z")
    expect(dayStart("2026-01-01", "Europe/Berlin").toISOString()).toBe("2025-12-31T23:00:00.000Z")
  })

  it("does calendar arithmetic and formatting", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01")
    expect(daysBetween("2026-10-01", "2026-10-31")).toBe(30)
    expect(localTime("2026-10-15T06:30:00Z", "Europe/Istanbul")).toBe("09:30")
    expect(lira(125_050)).toBe("1.250,50 TL")
  })
})
