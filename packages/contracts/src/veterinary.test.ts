import { describe, expect, it } from "vitest"
import {
  addCalendarDays,
  DEFAULT_VACCINE_TYPES,
  nextDueDate,
  suggestDose,
  vaccineTypeSchema,
} from "./veterinary.js"
import { DEFAULT_VET_CATALOG } from "./vertical.js"

const karma = { seriesDoses: 3, seriesIntervalDays: 21, boosterDays: 365 }
const kuduz = { seriesDoses: 1, seriesIntervalDays: null, boosterDays: 365 }

describe("vaccine schedule", () => {
  it("adds calendar days across months and leap years", () => {
    expect(addCalendarDays("2026-10-21", 21)).toBe("2026-11-11")
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29")
    expect(addCalendarDays("2026-12-31", 365)).toBe("2027-12-31")
  })

  it("walks a series, then boosters", () => {
    expect(suggestDose(karma, null)).toBe(1)
    expect(suggestDose(karma, { dose: 1 })).toBe(2)
    expect(suggestDose(karma, { dose: 3 })).toBeNull()
    expect(suggestDose(karma, { dose: null })).toBeNull()
    expect(suggestDose(kuduz, null)).toBeNull()

    expect(nextDueDate(karma, 1, "2026-10-01")).toBe("2026-10-22")
    expect(nextDueDate(karma, 3, "2026-10-01")).toBe("2027-10-01")
    expect(nextDueDate(karma, null, "2026-10-01")).toBe("2027-10-01")
    expect(nextDueDate(kuduz, null, "2026-10-01")).toBe("2027-10-01")
    expect(nextDueDate({ ...kuduz, boosterDays: null }, null, "2026-10-01")).toBeNull()
  })

  it("needs an interval for a series", () => {
    expect(vaccineTypeSchema.safeParse({ name: "X", seriesDoses: 2 }).success).toBe(false)
    expect(
      vaccineTypeSchema.safeParse({ name: "X", seriesDoses: 2, seriesIntervalDays: 14 }).success,
    ).toBe(true)
  })

  it("links every default vaccine to a default service", () => {
    const names = new Set(DEFAULT_VET_CATALOG.map((c) => c.name))
    for (const v of DEFAULT_VACCINE_TYPES) expect(names.has(v.catalogName), v.name).toBe(true)
  })
})
