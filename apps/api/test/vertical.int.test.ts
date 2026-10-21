import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { DEFAULT_TREATMENT_CATALOG, DEFAULT_VET_CATALOG } from "@clinic/contracts"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { adminPool, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

describe("clinic vertical (K-044)", () => {
  it("defaults to dental and seeds the dental catalogue", async () => {
    const { client } = await signupOwner(app)
    expect((await client.get("/auth/me")).body.vertical).toBe("dental")
    expect((await client.get("/treatment-catalog")).body).toHaveLength(
      DEFAULT_TREATMENT_CATALOG.length,
    )
  })

  it("vet clinics get their own catalogue and no mouth chart", async () => {
    const { client: c } = await signupOwner(app, "Pati Veteriner", "vet")
    expect((await c.get("/auth/me")).body.vertical).toBe("vet")
    const catalog = (await c.get("/treatment-catalog")).body as { name: string; scope: string }[]
    expect(catalog).toHaveLength(DEFAULT_VET_CATALOG.length)
    expect(catalog.every((x) => x.scope === "general")).toBe(true)

    const patient = (await c.post("/patients", { firstName: "Pamuk", lastName: "Yılmaz" })).body
    for (const res of [
      await c.get(`/patients/${patient.id}/findings`),
      await c.post(`/patients/${patient.id}/findings`, { tooth: 16, kind: "caries" }),
      await c.get(`/patients/${patient.id}/anamnesis`),
    ])
      expect(res.body.code).toBe("VERTICAL_MISMATCH")

    // Services (plans) are shared, but without teeth or jaws.
    const plan = (await c.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" })).body
    const items = `/treatment-plans/${plan.id}/items`
    expect((await c.post(items, { name: "Muayene", teeth: [16] })).body.code).toBe(
      "INVALID_LOCATION",
    )
    expect((await c.post(items, { name: "Muayene", price: 50_000 })).status).toBe(201)
  })

  it("cannot be changed after signup", async () => {
    const { clinicId } = await signupOwner(app)
    const pool = adminPool()
    try {
      await expect(
        pool.query("update app.clinics set vertical = 'vet' where id = $1", [clinicId]),
      ).rejects.toThrow(/immutable/)
    } finally {
      await pool.end()
    }
  })
})
