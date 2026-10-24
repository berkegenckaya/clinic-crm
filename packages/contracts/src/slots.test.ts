import { describe, expect, it } from "vitest"
import { freeStarts, hhmm, nextOpenDay, openRanges } from "./slots.js"

describe("free slots", () => {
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

  it("skips closed days to the next working day", () => {
    // 2026-10-24 is a Saturday.
    expect(nextOpenDay([{}], "2026-10-24")).toBe("2026-10-26")
    expect(nextOpenDay([{}], "2026-10-22")).toBe("2026-10-23")
    const sundays = { "7": [{ open: "10:00", close: "14:00" }] }
    expect(nextOpenDay([{ "1": [{ open: "09:00", close: "12:00" }] }, sundays], "2026-10-24")).toBe(
      "2026-10-25",
    )
    expect(nextOpenDay([], "2026-10-24")).toBe("2026-10-25")
  })
})
