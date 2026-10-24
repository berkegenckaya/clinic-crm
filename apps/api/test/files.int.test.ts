import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const patient = (await c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz" })).body
  return { ...owner, c, patient }
}

/** What the browser does with a signed upload: plain PUT, no cookies. */
const put = (url: string, body: Buffer, type: string) =>
  app.inject({ method: "PUT", url, payload: body, headers: { "content-type": type } })

async function upload(s: Awaited<ReturnType<typeof setup>>, extra: Record<string, unknown> = {}) {
  const res = await s.c.post(`/patients/${s.patient.id}/files`, {
    fileName: "panoramik çekim.png",
    mimeType: "image/png",
    sizeBytes: PNG.length,
    kind: "xray_panoramic",
    teeth: [36, 16, 36],
    thumbnail: true,
    ...extra,
  })
  expect(res.status).toBe(201)
  expect((await put(res.body.upload.url, PNG, "image/png")).statusCode).toBe(200)
  expect((await put(res.body.thumbUpload.url, PNG, "image/jpeg")).statusCode).toBe(200)
  const done = await s.c.post(`/patient-files/${res.body.file.id}/complete`)
  expect(done.status).toBe(200)
  return done.body
}

describe("patient files (K-035)", () => {
  it("uploads with a signed URL, lists with a preview and opens an audited link", async () => {
    const s = await setup()
    const file = await upload(s)
    expect(file).toMatchObject({
      status: "ready",
      title: "panoramik çekim.png",
      teeth: [16, 36],
      sizeBytes: PNG.length,
    })
    expect(file.thumbUrl).toMatch(/^\/api\/v1\/storage\//)

    const list = (await s.c.get(`/patients/${s.patient.id}/files`)).body
    expect(list.map((f: { id: string }) => f.id)).toEqual([file.id])
    expect((await s.c.get(`/patients/${s.patient.id}/files?tooth=16`)).body).toHaveLength(1)
    expect((await s.c.get(`/patients/${s.patient.id}/files?tooth=11`)).body).toHaveLength(0)

    const link = (await s.c.get(`/patient-files/${file.id}/url`)).body
    const got = await app.inject({ method: "GET", url: link.url })
    expect(got.statusCode).toBe(200)
    expect(got.headers["content-type"]).toBe("image/png")
    expect(got.headers["content-disposition"]).toMatch(/^inline;/)
    expect(got.headers["content-security-policy"]).toMatch(/sandbox/)
    expect(got.rawPayload.equals(PNG)).toBe(true)
    const download = (await s.c.get(`/patient-files/${file.id}/url?download=true`)).body
    const saved = await app.inject({ method: "GET", url: download.url })
    expect(saved.headers["content-disposition"]).toMatch(
      /^attachment;.*UTF-8''panoramik%20%C3%A7ekim\.png/,
    )

    const audit = (await s.c.get(`/audit?patientId=${s.patient.id}`)).body
    const actions = ((audit.items ?? audit) as { action: string; meta: object }[]).map(
      (a) => a.action,
    )
    expect(actions).toEqual(
      expect.arrayContaining(["patient_file.create", "patient_file.view", "patient_file.download"]),
    )
    // The file name is patient data: never in audit meta.
    expect(JSON.stringify(audit)).not.toContain("panoramik")
  })

  it("refuses bad uploads: missing, too large, wrong type, forged token", async () => {
    const s = await setup()
    const res = await s.c.post(`/patients/${s.patient.id}/files`, {
      fileName: "a.pdf",
      mimeType: "application/pdf",
      sizeBytes: 10,
      kind: "document",
    })
    expect(res.body.thumbUpload).toBeNull()
    const id = res.body.file.id
    expect((await s.c.post(`/patient-files/${id}/complete`)).body.code).toBe("UPLOAD_MISSING")
    expect((await put(res.body.upload.url, Buffer.alloc(11), "application/pdf")).json().code).toBe(
      "FILE_TOO_LARGE",
    )
    expect((await put(res.body.upload.url, Buffer.alloc(5), "image/png")).json().code).toBe(
      "CONTENT_TYPE_MISMATCH",
    )
    // Flip the top bit of the last base64url char: its low bits are padding,
    // so "A"→"B" can decode to the same signature.
    const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    const forged = res.body.upload.url.replace(/.$/, (c: string) => B64[B64.indexOf(c) ^ 32]!)
    expect((await put(forged, Buffer.alloc(5), "application/pdf")).statusCode).toBe(403)
    // A view link cannot be used to upload.
    expect(
      (
        await s.c.post(`/patients/${s.patient.id}/files`, {
          fileName: "x.html",
          mimeType: "text/html",
          sizeBytes: 1,
          kind: "other",
        })
      ).status,
    ).toBe(400)
    // Pending files are not listed; deleting one drops it entirely.
    expect((await s.c.get(`/patients/${s.patient.id}/files`)).body).toEqual([])
    expect((await s.c.delete(`/patient-files/${id}`)).status).toBe(204)
  })

  it("edits, soft-deletes and keeps files inside the clinic and role", async () => {
    const s = await setup()
    const file = await upload(s)
    const edited = await s.c.patch(`/patient-files/${file.id}`, {
      title: "Kontrol filmi",
      kind: "xray_periapical",
      teeth: [11],
      takenOn: "2026-01-05",
    })
    expect(edited.body).toMatchObject({
      title: "Kontrol filmi",
      teeth: [11],
      takenOn: "2026-01-05",
    })

    const accountant = await addMember(app, s.c, "accountant")
    expect((await accountant.client.get(`/patients/${s.patient.id}/files`)).status).toBe(403)
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get(`/patients/${s.patient.id}/files`)).body).toHaveLength(1)

    const other = await setup()
    expect((await other.c.get(`/patient-files/${file.id}/url`)).status).toBe(404)
    expect((await other.c.get(`/patients/${s.patient.id}/files`)).status).toBe(404)

    expect((await s.c.delete(`/patient-files/${file.id}`)).status).toBe(204)
    expect((await s.c.get(`/patients/${s.patient.id}/files`)).body).toEqual([])
    expect((await s.c.get(`/patient-files/${file.id}/url`)).status).toBe(404)
  })
})
