import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const getDoc = async () => {
  const res = await app.inject({ method: "GET", url: "/api/docs/openapi.json" })
  expect(res.statusCode).toBe(200)
  return res.json()
}

describe("OpenAPI document", () => {
  it("documents request bodies from the zod contracts", async () => {
    const doc = await getDoc()
    const body =
      doc.paths["/api/v1/auth/signup"].post.requestBody.content["application/json"].schema
    expect(body.required).toEqual(
      expect.arrayContaining(["email", "password", "clinicName", "fullName"]),
    )
    expect(body.properties.password.minLength).toBe(10)
  })

  it("documents query parameters", async () => {
    const doc = await getDoc()
    const names = doc.paths["/api/v1/patients"].get.parameters.map((p: { name: string }) => p.name)
    expect(names).toEqual(expect.arrayContaining(["q", "cursor", "limit"]))
  })

  it("documents auth and the required permission from the same decorators the guard uses", async () => {
    const doc = await getDoc()
    const del = doc.paths["/api/v1/patients/{id}"].delete
    expect(del["x-required-permission"]).toBe("patients.delete")
    expect(del.security).toEqual(expect.arrayContaining([{ "clinic-session": [] }, { csrf: [] }]))
    expect(doc.paths["/api/v1/platform/clinics"].get.security).toEqual(
      expect.arrayContaining([{ "platform-session": [] }]),
    )
  })

  it("serves the Swagger UI", async () => {
    const res = await app.inject({ method: "GET", url: "/api/docs" })
    expect(res.statusCode).toBe(200)
    expect(res.body).toContain("swagger")
  })
})

describe("in production", () => {
  it("is disabled by default", async () => {
    const prod = await startApp({
      NODE_ENV: "production",
      S3_BUCKET: "test-files",
      MAIL_FROM: "Klinik CRM <no-reply@example.test>",
    })
    try {
      expect((await prod.inject({ method: "GET", url: "/api/docs/openapi.json" })).statusCode).toBe(
        404,
      )
    } finally {
      await prod.close()
    }
  })
})
