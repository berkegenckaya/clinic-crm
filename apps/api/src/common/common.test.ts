import { randomBytes } from "node:crypto"
import { describe, expect, it } from "vitest"
import { clinicSlug } from "../identity/auth.service.js"
import { decrypt, encrypt, hmac } from "./crypto.js"
import { normalizePhone } from "./phone.js"

describe("encryption", () => {
  const key = randomBytes(32)

  it("round-trips and uses a fresh IV every time", () => {
    const a = encrypt(key, "10000000146")
    const b = encrypt(key, "10000000146")
    expect(a.equals(b)).toBe(false)
    expect(decrypt(key, a)).toBe("10000000146")
  })

  it("detects tampering", () => {
    const c = encrypt(key, "secret")
    c[c.length - 1]! ^= 1
    expect(() => decrypt(key, c)).toThrow()
  })

  it("refuses another key", () => {
    expect(() => decrypt(randomBytes(32), encrypt(key, "x"))).toThrow()
  })

  it("hmac is deterministic per key", () => {
    expect(hmac(key, "a")).toBe(hmac(key, "a"))
    expect(hmac(key, "a")).not.toBe(hmac(randomBytes(32), "a"))
  })
})

describe("clinicSlug", () => {
  it("transliterates Turkish and adds a random suffix", () => {
    expect(clinicSlug("Gülüş Ağız ve Diş Sağlığı")).toMatch(
      /^gulus-agiz-ve-dis-sagligi-[a-z2-9]{4}$/,
    )
    expect(clinicSlug("IŞIK DENTAL")).toMatch(/^isik-dental-/)
    expect(clinicSlug("!!!")).toMatch(/^klinik-/)
  })
})

describe("normalizePhone", () => {
  it("accepts common Turkish formats", () => {
    for (const v of ["0532 123 45 67", "5321234567", "+90 (532) 123-45-67", "905321234567"])
      expect(normalizePhone(v)).toBe("+905321234567")
  })

  it("keeps foreign numbers in E.164", () => {
    expect(normalizePhone("+49 30 901820")).toBe("+4930901820")
  })

  it("treats empty as null and rejects garbage", () => {
    expect(normalizePhone("  ")).toBeNull()
    expect(() => normalizePhone("123")).toThrow()
  })
})
