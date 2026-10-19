import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import type pg from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, adminPool, signupOwner, startApp } from "./helpers.js"

/** Fake Netgsm: records requests, answers with whatever `next` holds. */
const calls: { auth: string | undefined; body: any }[] = []
let next: { status: number; body: unknown } = { status: 200, body: { code: "00", jobid: "JOB1" } }
let fake: Server
let app: NestFastifyApplication
let admin: pg.Pool

beforeAll(async () => {
  fake = createServer((req, res) => {
    let raw = ""
    req.on("data", (c) => (raw += c))
    req.on("end", () => {
      calls.push({ auth: req.headers.authorization, body: JSON.parse(raw || "{}") })
      res.writeHead(next.status, { "content-type": "application/json" })
      res.end(JSON.stringify(next.body))
    })
  })
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r))
  const { port } = fake.address() as AddressInfo
  app = await startApp({ NETGSM_API_URL: `http://127.0.0.1:${port}` })
  admin = adminPool()
})
afterAll(async () => {
  await admin?.end()
  await app?.close()
  fake?.close()
})

const settings = {
  provider: "netgsm",
  username: "8503000000",
  password: "gizli-parola",
  header: "DISKLINIK",
  enabled: true,
}

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const patient = (
    await c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz", phone: "05321234567" })
  ).body
  return { c, patient }
}

describe("SMS provider (K-041)", () => {
  it("stores the account with an encrypted, write-only password", async () => {
    const s = await setup()
    expect((await s.c.get("/integrations/sms")).body).toBeNull()
    const noPassword = { ...settings, password: undefined }
    expect((await s.c.put("/integrations/sms", noPassword)).body.code).toBe("SMS_PASSWORD_REQUIRED")
    expect(
      (await s.c.put("/integrations/sms", { ...settings, header: "DİŞ KLİNİK" })).body.code,
    ).toBe("VALIDATION_FAILED")

    const saved = await s.c.put("/integrations/sms", settings)
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual({
      provider: "netgsm",
      username: "8503000000",
      header: "DISKLINIK",
      enabled: true,
      hasPassword: true,
      verifiedAt: null,
      lastError: null,
    })
    expect(JSON.stringify(saved.body)).not.toContain("gizli")
    const { rows } = await admin.query(
      "select encode(secret, 'escape') as s from app.clinic_integrations where username = $1",
      [settings.username],
    )
    expect(rows.every((r) => !String(r.s).includes("gizli-parola"))).toBe(true)

    // Saving without a password keeps the old one.
    expect((await s.c.put("/integrations/sms", { ...noPassword, enabled: false })).status).toBe(200)
  })

  it("sends SMS through the provider and records success or the provider code", async () => {
    const s = await setup()
    await s.c.put("/integrations/sms", settings)
    calls.length = 0
    next = { status: 200, body: { code: "00", jobid: "JOB1" } }

    const tested = await s.c.post("/integrations/sms/test", { phone: "0533 999 88 77" })
    expect(tested.status).toBe(200)
    expect(tested.body.verifiedAt).toBeTruthy()
    expect(calls[0]!.auth).toBe(
      `Basic ${Buffer.from("8503000000:gizli-parola").toString("base64")}`,
    )
    expect(calls[0]!.body.messages).toEqual([
      { msg: "Klinik CRM SMS ayarı çalışıyor.", no: "5339998877" },
    ])

    expect((await s.c.get("/messages/status")).body.sms).toEqual({
      provider: "netgsm",
      enabled: true,
    })
    const sent = await s.c.post("/messages", {
      purpose: "appointment_reminder",
      channel: "sms",
      messages: [{ patientId: s.patient.id, body: "Yarın 10:30 randevunuz var." }],
    })
    expect(sent.status).toBe(201)
    expect(sent.body[0]).toMatchObject({ provider: "netgsm", status: "sent", error: null })
    expect(calls[1]!.body).toMatchObject({
      msgheader: "DISKLINIK",
      iysfilter: "0",
      encoding: "tr",
      messages: [{ msg: "Yarın 10:30 randevunuz var.", no: "5321234567" }],
    })

    // WhatsApp stays manual.
    const wa = await s.c.post("/messages", {
      purpose: "general",
      channel: "whatsapp",
      messages: [{ patientId: s.patient.id, body: "Merhaba" }],
    })
    expect(wa.body[0]).toMatchObject({ provider: "manual", status: "prepared" })

    // Provider refuses the header: the message is failed with its code.
    next = { status: 406, body: { code: "40" } }
    const failed = await s.c.post("/messages", {
      purpose: "general",
      channel: "sms",
      messages: [{ patientId: s.patient.id, body: "Merhaba" }],
    })
    expect(failed.body[0]).toMatchObject({ status: "failed", error: "40" })
    expect((await s.c.get("/integrations/sms")).body.lastError).toBe("40")
    expect((await s.c.post("/integrations/sms/test", { phone: "05339998877" })).body.code).toBe(
      "SMS_PROVIDER_40",
    )
  })

  it("only settings managers see or change the account", async () => {
    const s = await setup()
    await s.c.put("/integrations/sms", settings)
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get("/integrations/sms")).body.code).toBe("PERMISSION_DENIED")
    // Other clinics do not see it.
    const other = await setup()
    expect((await other.c.get("/integrations/sms")).body).toBeNull()
    expect((await other.c.get("/messages/status")).body.sms.enabled).toBe(false)
  })
})
