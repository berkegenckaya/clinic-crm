import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { adminPool, PASSWORD, startApp, uniqueEmail } from "./helpers.js"

// AWS: Cloudflare + kamal-proxy in front of the API (TRUST_PROXY_HOPS=2).
let app: NestFastifyApplication
beforeAll(async () => (app = await startApp({ TRUST_PROXY_HOPS: "2" })))
afterAll(() => app?.close())

describe("client IP behind proxies", () => {
  it("trusts only the configured proxy hops, so a forged X-Forwarded-For is ignored", async () => {
    // The client prepends a fake address; Cloudflare appends the real one,
    // kamal-proxy the Cloudflare edge.
    const email = uniqueEmail("ip")
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: { clinicName: "IP Kliniği", fullName: "Dr. IP", email, password: PASSWORD },
      headers: { "x-forwarded-for": "6.6.6.6, 198.51.100.9, 172.70.1.1" },
    })
    expect(res.statusCode).toBe(201)
    const pool = adminPool()
    try {
      const { rows } = await pool.query(
        "select s.ip from app.sessions s join app.users u on u.id = s.user_id where u.email = $1",
        [email],
      )
      expect(rows).toEqual([{ ip: "198.51.100.9" }])
    } finally {
      await pool.end()
    }
  })
})
