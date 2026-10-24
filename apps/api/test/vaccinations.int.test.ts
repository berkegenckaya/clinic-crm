import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addCalendarDays, renderMessage } from "@clinic/contracts"
import { addMember, adminPool, signupOwner, startApp, totp, type Client } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date())
const day = (n: number) => addCalendarDays(today, n)

type VaccineType = { id: string; name: string; catalogId: string | null; price: number | null }

async function vetClinic() {
  return (await signupOwner(app, "Pati Veteriner", "vet")).client
}

async function animal(c: Client, body: Record<string, unknown>) {
  const res = await c.post("/animals", { species: "cat", ...body })
  if (res.status !== 201) throw new Error(`animal failed: ${JSON.stringify(res.body)}`)
  return res.body as { id: string; version: number }
}

async function types(c: Client) {
  const res = await c.get("/vaccine-types")
  expect(res.status).toBe(200)
  const list = res.body as VaccineType[]
  return (name: string) => list.find((t) => t.name === name)!
}

async function give(c: Client, patientId: string, body: Record<string, unknown>) {
  const res = await c.post(`/patients/${patientId}/vaccinations`, body)
  if (res.status !== 201) throw new Error(`vaccination failed: ${JSON.stringify(res.body)}`)
  return res.body as {
    id: string
    dose: number | null
    nextDueOn: string | null
    planItemId: string | null
  }
}

describe("vaccinations (K-046)", () => {
  it("walks a series: doses, next dates, the charge and only the latest dose reminding", async () => {
    const c = await vetClinic()
    const type = await types(c)
    const karma = type("Karma (kedi)")
    // Defaults are linked to the default price list.
    expect(karma.catalogId).not.toBeNull()
    await c.patch(`/treatment-catalog/${karma.catalogId}`, { price: 85_000 })
    expect((await types(c))("Karma (kedi)").price).toBe(85_000)

    const pamuk = await animal(c, {
      name: "Pamuk",
      client: { firstName: "Ahmet", lastName: "Yılmaz", phone: "0532 111 22 33" },
    })
    const first = await give(c, pamuk.id, { vaccineTypeId: karma.id, givenOn: day(-21) })
    expect(first).toMatchObject({ dose: 1, nextDueOn: today })
    // Charged as a performed service at the catalogue price.
    const services = (await c.get(`/treatment-plan-items?patientId=${pamuk.id}&status=done`)).body
    expect(services).toMatchObject([
      { id: first.planItemId, name: "Karma aşı (kedi)", price: 85_000 },
    ])

    const second = await give(c, pamuk.id, { vaccineTypeId: karma.id, lotNo: "L4471" })
    expect(second).toMatchObject({ dose: 2, nextDueOn: day(21) })
    const third = await give(c, pamuk.id, {
      vaccineTypeId: karma.id,
      givenOn: today,
      dose: 3,
      charge: false,
    })
    expect(third).toMatchObject({ dose: 3, nextDueOn: day(365), planItemId: null })

    const list = (await c.get(`/patients/${pamuk.id}/vaccinations`)).body
    expect(list.map((v: { dose: number; superseded: boolean }) => [v.dose, v.superseded])).toEqual([
      [3, false],
      [2, true],
      [1, true],
    ])

    // Printing the vaccine card is audited like other patient documents.
    expect(
      (await c.post(`/patients/${pamuk.id}/exports`, { kind: "vaccine_card" })).status,
    ).toBeLessThan(300)

    // Deleting the latest dose cancels nothing it did not charge and reopens the one before.
    expect((await c.delete(`/vaccinations/${third.id}`)).status).toBe(204)
    const reopened = (await c.get(`/patients/${pamuk.id}/vaccinations`)).body
    expect(reopened[0]).toMatchObject({ id: second.id, superseded: false })

    // Deleting a charged dose cancels its service line.
    await c.delete(`/vaccinations/${second.id}`)
    const items = (await c.get(`/treatment-plan-items?patientId=${pamuk.id}`)).body as {
      id: string
      status: string
    }[]
    expect(items.find((i) => i.id === second.planItemId)?.status).toBe("cancelled")
    expect(items.find((i) => i.id === first.planItemId)?.status).toBe("done")
  })

  it("back-dated shots, free-text vaccines and validation", async () => {
    const c = await vetClinic()
    const type = await types(c)
    const kuduz = type("Kuduz")
    const karma = type("Karma (kedi)")
    const p = await animal(c, { name: "Duman", client: { firstName: "Elif", lastName: "Su" } })

    const recent = await give(c, p.id, {
      vaccineTypeId: kuduz.id,
      givenOn: day(-10),
      charge: false,
    })
    // An older shot entered later does not reopen anything.
    const old = await give(c, p.id, { vaccineTypeId: kuduz.id, givenOn: day(-400), charge: false })
    const list = (await c.get(`/patients/${p.id}/vaccinations`)).body as {
      id: string
      superseded: boolean
    }[]
    expect(list.find((v) => v.id === recent.id)?.superseded).toBe(false)
    expect(list.find((v) => v.id === old.id)?.superseded).toBe(true)

    // Outside the list: no schedule unless a date is given.
    expect(await give(c, p.id, { name: "Mantar aşısı" })).toMatchObject({
      dose: null,
      nextDueOn: null,
      planItemId: null,
    })
    expect(await give(c, p.id, { name: "Mantar aşısı", nextDueOn: day(14) })).toMatchObject({
      nextDueOn: day(14),
    })

    const bad = async (body: Record<string, unknown>) =>
      (await c.post(`/patients/${p.id}/vaccinations`, body)).body.code
    expect(await bad({ vaccineTypeId: kuduz.id, givenOn: day(1) })).toBe("INVALID_DATE")
    expect(await bad({ vaccineTypeId: kuduz.id, nextDueOn: today })).toBe("INVALID_DATE")
    expect(await bad({ vaccineTypeId: karma.id, dose: 4 })).toBe("INVALID_DOSE")
    expect(await bad({ vaccineTypeId: kuduz.id, dose: 1 })).toBe("INVALID_DOSE")
    expect((await c.patch(`/vaccinations/${recent.id}`, { nextDueOn: null })).body).toMatchObject({
      nextDueOn: null,
    })

    // A type in use is deactivated, not deleted.
    expect((await c.delete(`/vaccine-types/${kuduz.id}`)).body.code).toBe("VACCINE_TYPE_IN_USE")
    const custom = await c.post("/vaccine-types", {
      name: "Leptospira",
      species: ["dog"],
      seriesDoses: 2,
      seriesIntervalDays: 28,
      boosterDays: 365,
    })
    expect(custom.status).toBe(201)
    expect((await c.post("/vaccine-types", { name: "X", seriesDoses: 2 })).status).toBe(400)
    expect((await c.delete(`/vaccine-types/${custom.body.id}`)).status).toBe(204)
  })

  it("due list and reminders speak to the owner about the animal", async () => {
    const c = await vetClinic()
    const type = await types(c)
    const kuduz = type("Kuduz")
    const pamuk = await animal(c, {
      name: "Pamuk",
      client: { firstName: "Ahmet", lastName: "Yılmaz", phone: "0532 111 22 33" },
    })
    const karabas = await animal(c, {
      name: "Karabaş",
      species: "dog",
      client: { kind: "organization", firstName: "Belediye Barınağı", phone: "0212 555 44 33" },
    })
    const gone = await animal(c, { name: "Eski", client: { firstName: "Can", lastName: "Er" } })
    // Overdue by 5 days, due in 3 days, due in 20 days, and a deceased animal.
    const late = await give(c, pamuk.id, {
      vaccineTypeId: kuduz.id,
      givenOn: day(-370),
      charge: false,
    })
    await give(c, karabas.id, { vaccineTypeId: kuduz.id, givenOn: day(-362), charge: false })
    await give(c, karabas.id, { name: "Bronşin", givenOn: day(-1), nextDueOn: day(20) })
    await give(c, gone.id, { vaccineTypeId: kuduz.id, givenOn: day(-363), charge: false })
    await c.patch(`/patients/${gone.id}/animal`, { deceased: true, version: gone.version })

    const due = (await c.get("/vaccinations/due?window=all")).body
    expect(due.counts).toEqual({ overdue: 1, week: 1, month: 2, remind_again: 0 })
    expect(due.rows.map((r: { patient: { name: string } }) => r.patient.name)).toEqual([
      "Pamuk",
      "Karabaş",
      "Karabaş",
    ])
    expect(due.rows[0]).toMatchObject({
      id: late.id,
      daysLeft: -5,
      owner: { name: "Ahmet Yılmaz", phoneE164: "+905321112233" },
      patient: { species: "cat" },
    })
    expect((await c.get("/vaccinations/due?window=overdue")).body.total).toBe(1)
    expect((await c.get("/vaccinations/due?window=week&species=dog")).body.total).toBe(1)
    expect((await c.get("/vaccinations/due?q=barinag")).body.total).toBe(2)

    // Reminders: 7 days ahead by default (the 20-day one is not listed yet).
    const audience = (await c.get("/messages/audience?audience=vaccines")).body
    expect(audience).toMatchObject({ purpose: "vaccine_due", commercial: false })
    expect(audience.rows).toHaveLength(2)
    const [a, b] = audience.rows
    expect(a).toMatchObject({ relatedId: late.id, owner: "Ahmet Yılmaz" })
    expect(a.detail).toBe("Kuduz · 5 gün gecikti")
    const template = (await c.get("/messages/templates")).body.find(
      (t: { purpose: string }) => t.purpose === "vaccine_due",
    )
    expect(renderMessage(template.body, a.vars)).toMatch(
      /^Sayın Ahmet Yılmaz, Pamuk için Kuduz aşısının zamanı/,
    )
    expect(renderMessage(template.body, b.vars)).toMatch(
      /^Sayın Belediye Barınağı, Karabaş için Kuduz/,
    )
    // Other lists use the owner too.
    const tpl = (await c.get("/messages/templates")).body.find(
      (t: { purpose: string }) => t.purpose === "appointment_reminder",
    )
    expect(tpl.body).toContain("{hayvan}")

    await c.patch("/clinic", { settings: { vaccineReminderDays: 30 } })
    expect((await c.get("/messages/audience?audience=vaccines")).body.rows).toHaveLength(3)

    // Sent once, the row shows it.
    await c.post("/messages", {
      purpose: "vaccine_due",
      channel: "whatsapp",
      messages: [{ patientId: pamuk.id, relatedId: late.id, body: "x" }],
    })
    const overdue = (await c.get("/vaccinations/due?window=overdue")).body.rows[0]
    expect(overdue.vars).toMatchObject({
      ad: "Ahmet",
      soyad: "Yılmaz",
      hayvan: "Pamuk",
      asi: "Kuduz",
    })
    expect(overdue.lastMessageAt).not.toBeNull()
    const after = (await c.get("/messages/audience?audience=vaccines")).body.rows
    expect(
      after.find((r: { relatedId: string }) => r.relatedId === late.id).lastMessageAt,
    ).not.toBe(null)
  })

  it("lists an unanswered reminder again, then gives up (V2.1)", async () => {
    const c = await vetClinic()
    const kuduz = (await types(c))("Kuduz")
    const pamuk = await animal(c, {
      name: "Pamuk",
      client: { firstName: "Ahmet", lastName: "Yılmaz", phone: "0532 111 22 33" },
    })
    const boncuk = await animal(c, {
      name: "Boncuk",
      client: { firstName: "Ayşe", lastName: "Kaya", phone: "0533 111 22 33" },
    })
    const late = await give(c, pamuk.id, {
      vaccineTypeId: kuduz.id,
      givenOn: day(-370),
      charge: false,
    })
    await give(c, boncuk.id, { vaccineTypeId: kuduz.id, givenOn: day(-366), charge: false })
    type Row = {
      id: string
      patient: { name: string }
      reminderState: string
      reminderCount: number
    }
    const overdue = async () => (await c.get("/vaccinations/due?window=overdue")).body.rows as Row[]
    const audienceRow = async () =>
      (
        (await c.get("/messages/audience?audience=vaccines")).body.rows as {
          relatedId: string
          reminderState: string
          reminderCount: number
        }[]
      ).find((r) => r.relatedId === late.id)!
    const remind = () =>
      c.post("/messages", {
        purpose: "vaccine_due",
        channel: "whatsapp",
        messages: [{ patientId: pamuk.id, relatedId: late.id, body: "x" }],
      })
    const pool = adminPool()
    // Moves this due date's reminders back, as if the days had passed.
    const wait = (days: number) =>
      pool.query(
        "update app.messages set created_at = created_at - make_interval(days => $2) where related_id = $1",
        [late.id, days],
      )
    try {
      expect((await overdue()).map((r) => [r.patient.name, r.reminderState])).toEqual([
        ["Pamuk", "pending"],
        ["Boncuk", "pending"],
      ])

      // Reminded: dimmed and moved to the end until the wait is over.
      await remind()
      expect((await overdue()).map((r) => [r.patient.name, r.reminderState])).toEqual([
        ["Boncuk", "pending"],
        ["Pamuk", "reminded"],
      ])
      expect(await audienceRow()).toMatchObject({ reminderState: "reminded", reminderCount: 1 })

      // 7 days later without an appointment: remind again.
      await wait(7)
      const due = (await c.get("/vaccinations/due?window=remind_again")).body
      expect(due.counts.remind_again).toBe(1)
      expect(due.rows).toHaveLength(1)
      expect(due.rows[0]).toMatchObject({
        id: late.id,
        reminderState: "remind_again",
        reminderCount: 1,
      })
      expect(await audienceRow()).toMatchObject({ reminderState: "remind_again" })

      // The second reminder is the last by default (2), then "no answer".
      await remind()
      await wait(7)
      expect((await overdue()).find((r) => r.id === late.id)).toMatchObject({
        reminderState: "gave_up",
        reminderCount: 2,
      })
      expect((await c.get("/vaccinations/due?window=remind_again")).body.total).toBe(0)
      expect(await audienceRow()).toMatchObject({ reminderState: "gave_up" })

      // The clinic allows a third.
      await c.patch("/clinic", { settings: { reminderMaxCount: 3 } })
      expect((await c.get("/vaccinations/due?window=remind_again")).body.total).toBe(1)
      expect((await c.patch("/clinic", { settings: { reminderRepeatDays: 0 } })).status).toBe(400)

      // A booked appointment takes the row out of the reminder flow.
      const branch = (await c.get("/branches")).body[0]
      const unit = (await c.post("/units", { branchId: branch.id, name: "Muayene 1" })).body
      const me = (await c.get("/members")).body[0]
      const start = new Date(Date.now() + 2 * 86_400_000)
      await c.post("/appointments", {
        patientId: pamuk.id,
        unitId: unit.id,
        doctorId: me.id,
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 1_800_000).toISOString(),
      })
      expect((await overdue()).find((r) => r.id === late.id)!.reminderState).toBe("scheduled")
      expect((await c.get("/vaccinations/due?window=remind_again")).body.total).toBe(0)
    } finally {
      await pool.end()
    }
  })

  it("is closed to dental clinics", async () => {
    const { client: c } = await signupOwner(app)
    expect((await c.get("/vaccine-types")).status).toBe(403)
    expect((await c.get("/vaccinations/due")).status).toBe(403)
    expect((await c.get("/messages/audience?audience=vaccines")).status).toBe(403)
  })

  it("a doctor limited to their own patients sees only their animals' vaccines", async () => {
    const c = await vetClinic()
    const kuduz = (await types(c))("Kuduz")
    const doctor = await addMember(app, c, "doctor")
    const s = await doctor.client.post("/auth/totp/setup")
    await doctor.client.post("/auth/totp/enable", { code: await totp(s.body.secret) })
    const members = (await c.get("/members")).body as { id: string; role: string }[]
    const doctorId = members.find((m) => m.role === "doctor")!.id
    const mine = await animal(c, { name: "Benim", client: { firstName: "A", lastName: "B" } })
    const other = await animal(c, { name: "Başka", client: { firstName: "C", lastName: "D" } })
    // Giving the vaccine puts the doctor on the animal's care team.
    await give(c, mine.id, { vaccineTypeId: kuduz.id, givenOn: day(-362), doctorId, charge: false })
    const theirs = await give(c, other.id, {
      vaccineTypeId: kuduz.id,
      givenOn: day(-362),
      charge: false,
    })
    await c.patch("/clinic", { settings: { doctorPatientScope: "own" } })

    const due = (await doctor.client.get("/vaccinations/due")).body
    expect(due.rows.map((r: { patient: { name: string } }) => r.patient.name)).toEqual(["Benim"])
    expect((await doctor.client.get(`/patients/${other.id}/vaccinations`)).status).toBe(404)
    expect((await doctor.client.patch(`/vaccinations/${theirs.id}`, { notes: "x" })).status).toBe(
      404,
    )
  })
})
