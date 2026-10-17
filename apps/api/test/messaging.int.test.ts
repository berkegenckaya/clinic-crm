import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const day = 86_400_000

async function setup() {
  const owner = await signupOwner(app, "Gülüş Kliniği")
  const c = owner.client
  const branch = (await c.get("/branches")).body[0]
  const unit = (await c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
  const me = (await c.get("/members")).body[0]
  const ayse = (
    await c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz", phone: "0532 123 45 67" })
  ).body
  // 11:00 tomorrow in the clinic's time zone (Europe/Istanbul, UTC+3).
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
    new Date(Date.now() + day),
  )
  const start = new Date(`${tomorrow}T11:00:00+03:00`)
  const appt = (
    await c.post("/appointments", {
      patientId: ayse.id,
      unitId: unit.id,
      doctorId: me.id,
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 1_800_000).toISOString(),
    })
  ).body
  return { ...owner, c, ayse, appt }
}

describe("messaging (K-032)", () => {
  it("seeds templates, lists tomorrow's visits and logs prepared messages", async () => {
    const s = await setup()
    const templates = (await s.c.get("/messages/templates")).body
    expect(templates.length).toBe(6)
    const reminder = templates.find(
      (t: { purpose: string }) => t.purpose === "appointment_reminder",
    )

    const list = (await s.c.get("/messages/audience?audience=tomorrow")).body
    expect(list).toMatchObject({ purpose: "appointment_reminder", commercial: false })
    expect(list.rows).toEqual([
      expect.objectContaining({
        relatedId: s.appt.id,
        phoneE164: "+905321234567",
        lastMessageAt: null,
        vars: expect.objectContaining({
          ad: "Ayşe",
          soyad: "Yılmaz",
          klinik: "Gülüş Kliniği",
          hekim: "Dr. Sahip",
          saat: "11:00",
        }),
      }),
    ])

    const sent = await s.c.post("/messages", {
      purpose: "appointment_reminder",
      channel: "whatsapp",
      templateId: reminder.id,
      messages: [
        { patientId: s.ayse.id, body: "Sayın Ayşe Yılmaz, yarın …", relatedId: s.appt.id },
      ],
    })
    expect(sent.status).toBe(201)
    expect(sent.body[0]).toMatchObject({
      status: "prepared",
      provider: "manual",
      toPhone: "+905321234567",
      memberName: "Dr. Sahip",
    })
    expect(sent.body[0].link).toMatch(/^https:\/\/wa\.me\/905321234567\?text=Say%C4%B1n/)

    const marked = await s.c.patch(`/messages/${sent.body[0].id}`, { status: "sent" })
    expect(marked.body).toMatchObject({ status: "sent" })
    expect(marked.body.sentAt).toBeTruthy()

    const again = (await s.c.get("/messages/audience?audience=tomorrow")).body.rows[0]
    expect(again.lastMessageAt).toBeTruthy()
    expect((await s.c.get(`/messages?patientId=${s.ayse.id}`)).body).toHaveLength(1)
  })

  it("needs marketing consent for commercial messages and a phone number", async () => {
    const s = await setup()
    const noPhone = (await s.c.post("/patients", { firstName: "Can", lastName: "Ak" })).body
    const send = (patientId: string, purpose: string) =>
      s.c.post("/messages", {
        purpose,
        channel: "sms",
        messages: [{ patientId, body: "Merhaba" }],
      })
    expect((await send(s.ayse.id, "birthday")).body.code).toBe("NO_MARKETING_CONSENT")
    expect((await send(noPhone.id, "general")).body.code).toBe("PATIENT_NO_PHONE")
    expect((await send(s.ayse.id, "general")).status).toBe(201)
  })

  it("keeps clinics apart and limits lists by role", async () => {
    const s = await setup()
    await s.c.post("/messages", {
      purpose: "general",
      channel: "whatsapp",
      messages: [{ patientId: s.ayse.id, body: "Merhaba" }],
    })
    const other = await signupOwner(app)
    expect((await other.client.get("/messages")).body).toEqual([])
    expect(
      (
        await other.client.post("/messages", {
          purpose: "general",
          channel: "whatsapp",
          messages: [{ patientId: s.ayse.id, body: "x" }],
        })
      ).status,
    ).toBe(404)

    const accountant = await addMember(app, s.c, "accountant")
    expect((await accountant.client.get("/messages/audience?audience=debtors")).status).toBe(200)
    expect((await accountant.client.get("/messages/audience?audience=tomorrow")).status).toBe(403)
  })
})
