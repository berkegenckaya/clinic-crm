import { describe, expect, it } from "vitest"
import {
  addCalendarDays,
  DEFAULT_LAB_PANELS,
  DEFAULT_VACCINE_TYPES,
  labCode,
  labFlag,
  labPanelSchema,
  nextDueDate,
  splitShares,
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
    for (const v of DEFAULT_VACCINE_TYPES)
      if (v.kind !== "medication") expect(names.has(v.catalogName), v.name).toBe(true)
  })
})

describe("package shares", () => {
  it("splits a price by weight and adds up exactly", () => {
    expect(splitShares(1000, [1, 1, 1])).toEqual([333, 333, 334])
    expect(splitShares(180000, [30000, 30000, 0])).toEqual([90000, 90000, 0])
    expect(splitShares(500, [0, 0])).toEqual([250, 250])
    expect(splitShares(0, [5, 5])).toEqual([0, 0])
    expect(splitShares(100, [])).toEqual([])
  })
})

describe("lab results (K-052)", () => {
  it("flags values outside the range they were measured with", () => {
    const ref = { refLow: 5.5, refHigh: 19.5 }
    expect(labFlag({ ...ref, value: 24.1 })).toBe("high")
    expect(labFlag({ ...ref, value: 5.4 })).toBe("low")
    expect(labFlag({ ...ref, value: 19.5 })).toBeNull()
    expect(labFlag({ refLow: null, refHigh: 10, value: 3 })).toBeNull()
    expect(labFlag({ ...ref, value: null })).toBeNull()
  })

  it("compares codes case- and punctuation-blind", () => {
    expect(labCode("Hct")).toBe("HCT")
    expect(labCode("T.Bil")).toBe("TBIL")
    expect(labCode("pH")).toBe("PH")
    expect(labCode("lökosit")).toBe(labCode("LÖKOSIT"))
  })

  it("ships valid default panels linked to the default price list", () => {
    const names = new Set(DEFAULT_VET_CATALOG.map((c) => c.name))
    for (const p of DEFAULT_LAB_PANELS) {
      expect(labPanelSchema.safeParse(p).success, p.name).toBe(true)
      if (p.catalogName) expect(names.has(p.catalogName), p.name).toBe(true)
      const codes = p.params.map((x) => labCode(x.code))
      expect(new Set(codes).size, p.name).toBe(codes.length)
    }
  })
})
