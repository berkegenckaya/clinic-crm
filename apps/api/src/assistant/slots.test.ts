import { describe, expect, it } from "vitest"
import { freeStarts, hhmm, openRanges } from "./slots.js"

describe("assistant free slots", () => {
  it("uses the branch hours, or Mon–Sat 09–18 when none are set", () => {
    expect(openRanges({}, 1)).toEqual([{ start: 540, end: 1080 }])
    expect(openRanges({}, 7)).toEqual([])
    const hours = { "1": [{ open: "10:00", close: "12:00" }] }
    expect(openRanges(hours, 1)).toEqual([{ start: 600, end: 720 }])
    expect(openRanges(hours, 2)).toEqual([])
  })

  it("lists grid starts where the visit fits between bookings", () => {
    const starts = freeStarts({
      open: [{ start: 540, end: 720 }],
      busy: [{ start: 600, end: 660 }],
      step: 30,
      duration: 30,
      notBefore: 550,
    })
    expect(starts.map(hhmm)).toEqual(["09:30", "11:00", "11:30"])
  })
})
