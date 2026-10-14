import { describe, expect, it } from "vitest"
import {
  DEFAULT_TREATMENT_CATALOG,
  isValidTooth,
  PERMANENT_TEETH,
  PRIMARY_TEETH,
} from "./clinical.js"

describe("FDI teeth", () => {
  it("accepts 32 permanent and 20 primary teeth only", () => {
    const valid = Array.from({ length: 90 }, (_, i) => i).filter(isValidTooth)
    expect(valid).toHaveLength(52)
    expect([10, 19, 49, 56, 86, 11.5].some(isValidTooth)).toBe(false)
  })

  it("lays the chart out as the dentist sees it", () => {
    expect(PERMANENT_TEETH.upper.slice(6, 10)).toEqual([12, 11, 21, 22])
    expect(PERMANENT_TEETH.lower.at(0)).toBe(48)
    expect(PRIMARY_TEETH.upper).toHaveLength(10)
    expect(PRIMARY_TEETH.lower.at(-1)).toBe(75)
  })

  it("default catalogue has unique names", () => {
    const names = DEFAULT_TREATMENT_CATALOG.map((c) => c.name)
    expect(new Set(names).size).toBe(names.length)
  })
})
