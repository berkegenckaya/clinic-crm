import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const branch = (await c.get("/branches")).body[0]
  const unit = (await c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
  const doctorId = (await c.get("/members")).body[0].id as string
  return { ...owner, c, unit, doctorId }
}

const PATIENTS = [
  {
    ref: "P-1",
    firstName: "Ayşe",
    lastName: "Yılmaz",
    phone: "0532 111 22 33",
    birthDate: "1980-03-05",
  },
  {
    ref: "P-2",
    firstName: "Mehmet",
    lastName: "Demir",
    phone: "+90 533 444 55 66",
    gender: "male",
  },
  { ref: "P-3", firstName: "Bozuk", lastName: "Telefon", phone: "12" },
  { firstName: "", lastName: "Adsız" },
  // Same phone and name as P-1, no number: the same person.
  { firstName: "AYŞE", lastName: "YILMAZ", phone: "05321112233" },
]

describe("import from another program (K-036)", () => {
  it("imports patients row by row, previews with a dry run and skips duplicates", async () => {
    const s = await setup()
    const dry = (await s.c.post("/imports/patients", { rows: PATIENTS, dryRun: true })).body
    expect(dry).toMatchObject({ created: 2, duplicates: 1, failed: 2 })
    expect(dry.rows[2]).toMatchObject({ status: "failed", code: "INVALID_PHONE", field: "phone" })
    expect(dry.rows[3]).toMatchObject({ status: "failed", code: "INVALID_FIRST_NAME" })
    expect(dry.rows[4]).toMatchObject({ status: "duplicate", code: "phone_name" })
    // The dry run saved nothing.
    expect((await s.c.get("/patients")).body.items).toHaveLength(0)

    const real = await s.c.post("/imports/patients", { rows: PATIENTS })
    expect(real.status).toBe(200)
    expect(real.body).toMatchObject({ created: 2, duplicates: 1, failed: 2 })
    const list = (await s.c.get("/patients")).body.items
    expect(list.map((p: { lastName: string }) => p.lastName).sort()).toEqual(["Demir", "Yılmaz"])

    // Running the same file again creates nothing.
    const again = (await s.c.post("/imports/patients", { rows: PATIENTS })).body
    expect(again).toMatchObject({ created: 0, duplicates: 3 })
    expect(again.rows[0]).toMatchObject({ code: "ref" })
  })

  it("imports appointments, matching patients by number, phone or name", async () => {
    const s = await setup()
    await s.c.post("/imports/patients", { rows: PATIENTS.slice(0, 2) })
    const base = { unitId: s.unit.id, doctorId: s.doctorId, durationMinutes: 45 }
    const rows = [
      { ...base, patientRef: "P-1", start: "2024-05-10T09:30", title: "Dolgu" },
      { ...base, patientPhone: "0533 444 55 66", start: "2099-01-02T14:00" },
      { ...base, patientName: "Mehmet Demir", start: "2024-06-01T10:00", status: "no_show" },
      {
        ...base,
        patientName: "Yeni Hasta",
        patientPhone: "0555 000 11 22",
        start: "2024-07-01T10:00",
      },
      { ...base, patientRef: "YOK", start: "2024-07-02T10:00" },
      {
        ...base,
        unitId: "00000000-0000-7000-8000-000000000000",
        patientRef: "P-1",
        start: "2024-07-03T10:00",
      },
    ]
    const res = (await s.c.post("/imports/appointments", { rows })).body
    expect(res).toMatchObject({ created: 3, duplicates: 0, failed: 3, patientsCreated: 0 })
    expect(res.rows[3]).toMatchObject({ code: "PATIENT_NOT_FOUND" })
    expect(res.rows[5]).toMatchObject({ code: "INVALID_UNIT" })

    const withNew = (await s.c.post("/imports/appointments", { rows, createMissingPatients: true }))
      .body
    // The first three are already there; "Yeni Hasta" is created; "YOK" has no name.
    expect(withNew).toMatchObject({ created: 1, duplicates: 3, patientsCreated: 1 })

    type A = { startsAt: string; endsAt: string; status: string; title: string | null }
    const range = async (from: string, to: string) =>
      (await s.c.get(`/appointments?from=${from}T00:00:00Z&to=${to}T00:00:00Z`)).body as A[]
    const list = [
      ...(await range("2024-05-01", "2024-06-10")),
      ...(await range("2024-06-25", "2024-08-01")),
      ...(await range("2098-12-25", "2099-01-20")),
    ]
    expect(list).toHaveLength(4)
    // Wall-clock time in Istanbul (UTC+3); past → completed, future → scheduled.
    const first = list.find((a) => a.title === "Dolgu")!
    expect(first).toMatchObject({
      startsAt: "2024-05-10T06:30:00.000Z",
      endsAt: "2024-05-10T07:15:00.000Z",
      status: "completed",
    })
    expect(list.find((a) => a.startsAt.startsWith("2099"))!.status).toBe("scheduled")
    expect(list.find((a) => a.startsAt.startsWith("2024-06"))!.status).toBe("no_show")
  })

  it("is for owners and admins only", async () => {
    const s = await setup()
    const doctor = await addMember(app, s.c, "assistant")
    expect((await doctor.client.post("/imports/patients", { rows: PATIENTS })).status).toBe(403)
  })
})
