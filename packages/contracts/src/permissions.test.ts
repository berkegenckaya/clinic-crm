import { describe, expect, it } from "vitest"
import { hasPermission, PERMISSIONS, ROLE_PERMISSIONS } from "./permissions.js"

describe("role permissions", () => {
  it("owner has every permission", () => {
    for (const p of PERMISSIONS) expect(hasPermission("owner", p)).toBe(true)
  })

  it("only owner manages the subscription and grants support access", () => {
    for (const role of ["admin", "doctor", "assistant", "accountant"] as const) {
      expect(hasPermission(role, "subscription.manage")).toBe(false)
      expect(hasPermission(role, "support.grant")).toBe(false)
    }
  })

  it("accountant never sees clinical records", () => {
    expect(hasPermission("accountant", "clinical.read")).toBe(false)
  })

  it("assistant can collect payments but not edit clinical records", () => {
    expect(hasPermission("assistant", "finance.collect")).toBe(true)
    expect(hasPermission("assistant", "clinical.write")).toBe(false)
  })

  it("doctors see no money (K-024)", () => {
    for (const p of ["finance.collect", "finance.read", "finance.write"] as const)
      expect(hasPermission("doctor", p)).toBe(false)
  })

  it("every role can read basic clinic data (branches, staff list)", () => {
    for (const role of ["owner", "admin", "doctor", "assistant", "accountant"] as const)
      expect(hasPermission(role, "clinic.read")).toBe(true)
  })

  it("every role bundle only contains known permissions", () => {
    for (const set of Object.values(ROLE_PERMISSIONS))
      for (const p of set) expect(PERMISSIONS).toContain(p)
  })
})
