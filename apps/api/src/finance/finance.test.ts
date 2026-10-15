import { describe, expect, it } from "vitest"
import { scheduleStatus, splitInstallments } from "./finance.service.js"

describe("splitInstallments", () => {
  it("splits evenly with the remainder last and clamps month ends", () => {
    const rows = splitInstallments({
      total: 1000,
      count: 3,
      firstDueDate: "2026-01-31",
      intervalMonths: 1,
    })
    expect(rows.map((r) => r.amount)).toEqual([333, 333, 334])
    expect(rows.map((r) => r.dueDate)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"])
  })

  it("supports longer intervals across years", () => {
    const rows = splitInstallments({
      total: 400,
      count: 2,
      firstDueDate: "2026-11-15",
      intervalMonths: 3,
    })
    expect(rows.map((r) => r.dueDate)).toEqual(["2026-11-15", "2027-02-15"])
  })
})

describe("scheduleStatus", () => {
  const rows = [
    { id: "a", seq: 1, dueDate: "2026-01-01", amount: 100 },
    { id: "b", seq: 2, dueDate: "2026-02-01", amount: 100 },
    { id: "c", seq: 3, dueDate: "2026-03-01", amount: 100 },
  ]
  it("pays in due order and marks late ones", () => {
    const s = scheduleStatus(rows, 150, "2026-02-15")
    expect(s.map((r) => [r.paid, r.status])).toEqual([
      [100, "paid"],
      [50, "overdue"],
      [0, "due"],
    ])
    expect(scheduleStatus(rows, 250, "2026-01-15")[2]!.status).toBe("partial")
    expect(scheduleStatus(rows, -50, "2026-01-15")[0]!.paid).toBe(0)
  })
})
