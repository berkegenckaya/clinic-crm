import { describe, expect, it } from "vitest"
import { openMinutes } from "./reports.service.js"

describe("openMinutes", () => {
  // 2026-10-19 is a Monday: Mon..Sun
  const week = [
    "2026-10-19",
    "2026-10-20",
    "2026-10-21",
    "2026-10-22",
    "2026-10-23",
    "2026-10-24",
    "2026-10-25",
  ]

  it("assumes Mon–Sat 09–18 when no hours are set", () => {
    expect(openMinutes({}, week)).toBe(6 * 540)
  })

  it("uses the branch's hours when set", () => {
    expect(openMinutes({ "1": [{ open: "09:00", close: "12:00" }] }, week)).toBe(180)
  })
})
