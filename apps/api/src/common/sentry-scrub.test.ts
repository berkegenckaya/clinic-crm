import type { Event } from "@sentry/nestjs"
import { describe, expect, it } from "vitest"
import { scrubEvent } from "./sentry-scrub.js"

describe("scrubEvent", () => {
  it("removes body, query, cookies, user and ids", () => {
    const event: Event = {
      user: { id: "u1", ip_address: "1.2.3.4" },
      request: {
        method: "POST",
        url: "https://app/api/v1/patients/01a13a5a-370e-7755-af57-caf0d5bdbbaf?q=Ayşe",
        data: { firstName: "Ayşe", nationalId: "10000000146" },
        cookies: { at: "token" },
        headers: { cookie: "at=token", "user-agent": "Firefox" },
      },
      exception: {
        values: [{ type: "DrizzleQueryError", value: "Failed query … params: Ayşe,05321112233" }],
      },
      breadcrumbs: [{ category: "query", message: "insert … Ayşe", data: { sql: "…" } }],
    }
    const out = JSON.stringify(scrubEvent(event))
    for (const leak of ["Ayşe", "10000000146", "token", "1.2.3.4", "05321112233", "01a13a5a"])
      expect(out).not.toContain(leak)
    expect(out).toContain("/api/v1/patients/:id")
    expect(out).toContain("Firefox")
  })

  it("keeps our own error codes", () => {
    const e = scrubEvent({
      exception: { values: [{ type: "ForbiddenException", value: "MFA_REQUIRED" }] },
    })
    expect(e.exception?.values?.[0]?.value).toBe("MFA_REQUIRED")
  })
})
