import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import type pg from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { adminPool, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
let admin: pg.Pool
beforeAll(async () => {
  app = await startApp()
  admin = adminPool()
})
afterAll(async () => {
  await admin?.end()
  await app?.close()
})

describe("database guarantees", () => {
  it("every table with clinic_id has row level security enabled and forced", async () => {
    const { rows } = await admin.query<{ table: string; enabled: boolean; forced: boolean }>(`
      select c.relname as table, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join information_schema.columns col
        on col.table_schema = n.nspname and col.table_name = c.relname and col.column_name = 'clinic_id'
      where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relispartition`)
    expect(rows.length).toBeGreaterThan(5)
    // Read by SECURITY DEFINER lookups before a clinic is selected; RLS still applies to clinic_app.
    const NOT_FORCED = new Set(["support_access_grants", "invitations", "patient_care_team"])
    for (const r of rows) {
      expect(r.enabled, r.table).toBe(true)
      if (!NOT_FORCED.has(r.table)) expect(r.forced, r.table).toBe(true)
    }
  })

  it("the application role cannot bypass RLS or rewrite the audit log", async () => {
    const { rows } = await admin.query(
      `select rolbypassrls from pg_roles where rolname in ('clinic_app', 'clinic_readonly')`,
    )
    expect(rows.every((r) => r.rolbypassrls === false)).toBe(true)
    const priv = await admin.query(
      `select has_table_privilege('clinic_app', 'app.audit_log', 'UPDATE') as u,
              has_table_privilege('clinic_app', 'app.audit_log', 'DELETE') as d,
              has_table_privilege('clinic_app', 'app.audit_log', 'INSERT') as i`,
    )
    expect(priv.rows[0]).toEqual({ u: false, d: false, i: true })
  })
})

describe("clinic isolation through the API", () => {
  it("clinic B can neither see nor change clinic A's patients", async () => {
    const a = await signupOwner(app, "A Kliniği")
    const b = await signupOwner(app, "B Kliniği")
    const created = await a.client.post("/patients", {
      firstName: "Gizli",
      lastName: "Hasta",
      phone: "05321112233",
    })
    expect(created.status).toBe(201)
    const id = created.body.id

    expect((await b.client.get(`/patients/${id}`)).status).toBe(404)
    expect((await b.client.patch(`/patients/${id}`, { notes: "x", version: 1 })).status).toBe(404)
    expect((await b.client.delete(`/patients/${id}`)).status).toBe(404)
    expect((await b.client.get("/patients?q=gizli")).body.items).toEqual([])
    expect((await a.client.get("/patients?q=gizli")).body.items).toHaveLength(1)
  })

  it("cannot attach a unit to another clinic's branch (composite foreign key)", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    const branchA = (await a.client.get("/branches")).body[0].id
    const res = await b.client.post("/units", { branchId: branchA, name: "Koltuk 1" })
    expect(res.body.code).toBe("INVALID_BRANCH")
    expect((await a.client.get("/units")).body).toHaveLength(1)
  })

  it("cannot switch into a clinic the user does not belong to", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    expect((await b.client.post("/auth/switch-clinic", { clinicId: a.clinicId })).body.code).toBe(
      "NOT_A_MEMBER",
    )
  })

  it("audit logs are per clinic", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    await a.client.post("/patients", { firstName: "Audit", lastName: "A" })
    const logB = (await b.client.get("/audit")).body as { clinicId: string }[]
    expect(logB.every((e) => e.clinicId === b.clinicId)).toBe(true)
  })

  it("dashboard stats count only the actor's clinic", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    await a.client.post("/patients", { firstName: "Bir", lastName: "A" })
    await a.client.post("/patients", { firstName: "İki", lastName: "A" })
    const sa = (await a.client.get("/patients/stats")).body
    const sb = (await b.client.get("/patients/stats")).body
    expect(sa).toMatchObject({ total: 2, last30Days: 2, previous30Days: 0 })
    expect(sa.monthly).toHaveLength(6)
    expect(sa.monthly.at(-1).count).toBe(2)
    expect(sb).toMatchObject({ total: 0, last30Days: 0 })
  })

  it("patient file numbers are sequential per clinic", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    const n1 = (await a.client.post("/patients", { firstName: "Bir", lastName: "A" })).body.fileNo
    const n2 = (await a.client.post("/patients", { firstName: "İki", lastName: "A" })).body.fileNo
    const m1 = (await b.client.post("/patients", { firstName: "Bir", lastName: "B" })).body.fileNo
    expect([n1, n2, m1]).toEqual([1, 2, 1])
  })
})

describe("patients", () => {
  it("finds Turkish names regardless of İ/ı and accents, and phones in any format", async () => {
    const { client } = await signupOwner(app)
    await client.post("/patients", {
      firstName: "IŞIK",
      lastName: "Çağlar",
      phone: "+90 (532) 999 88 77",
    })
    for (const q of ["isik", "Işık", "ışık", "caglar", "0532 999", "5329998877"])
      expect((await client.get(`/patients?q=${encodeURIComponent(q)}`)).body.items, q).toHaveLength(
        1,
      )
  })

  it("finds a patient by file no; '#n' matches only the file no", async () => {
    const { client } = await signupOwner(app)
    const a = (await client.post("/patients", { firstName: "Dosya", lastName: "Bir" })).body
    await client.post("/patients", { firstName: "Dosya", lastName: "İki", phone: "05321234567" })
    const ids = async (q: string) =>
      (await client.get(`/patients?q=${encodeURIComponent(q)}`)).body.items.map(
        (p: { id: string }) => p.id,
      )
    expect(await ids(`#${a.fileNo}`)).toEqual([a.id])
    expect(await ids(String(a.fileNo))).toContain(a.id)
    expect(await ids("#999")).toEqual([])
  })

  it("rejects stale edits (optimistic locking)", async () => {
    const { client } = await signupOwner(app)
    const p = (await client.post("/patients", { firstName: "Ali", lastName: "Veli" })).body
    expect(
      (await client.patch(`/patients/${p.id}`, { notes: "ilk", version: p.version })).status,
    ).toBe(200)
    expect(
      (await client.patch(`/patients/${p.id}`, { notes: "eski", version: p.version })).body.code,
    ).toBe("VERSION_CONFLICT")
  })

  it("clears optional fields with null", async () => {
    const { client } = await signupOwner(app)
    const p = (
      await client.post("/patients", {
        firstName: "Ali",
        lastName: "Veli",
        phone: "0532 111 22 33",
        notes: "not",
        nationalId: "10000000146",
      })
    ).body
    const r = await client.patch(`/patients/${p.id}`, {
      phone: null,
      notes: null,
      nationalId: null,
      version: p.version,
    })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ phoneE164: null, notes: null, hasNationalId: false })
  })

  it("stores the national id only encrypted and never returns it", async () => {
    const { client } = await signupOwner(app)
    const p = (
      await client.post("/patients", { firstName: "Tc", lastName: "Li", nationalId: "10000000146" })
    ).body
    expect(p.hasNationalId).toBe(true)
    expect(JSON.stringify(p)).not.toContain("10000000146")
    const raw = await admin.query(
      "select national_id_enc::text as enc from app.patients where id = $1",
      [p.id],
    )
    expect(raw.rows[0].enc).not.toContain("10000000146")
  })

  it("records every patient view in the audit log", async () => {
    const { client } = await signupOwner(app)
    const p = (await client.post("/patients", { firstName: "Gör", lastName: "Ül" })).body
    await client.get(`/patients/${p.id}`)
    const log = (await client.get(`/audit?patientId=${p.id}`)).body as { action: string }[]
    expect(log.map((e) => e.action)).toEqual(
      expect.arrayContaining(["patient.create", "patient.view"]),
    )
  })

  it("paginates with a cursor", async () => {
    const { client } = await signupOwner(app)
    for (let i = 0; i < 5; i++)
      await client.post("/patients", { firstName: `Sayfa${i}`, lastName: "Test" })
    const page1 = (await client.get("/patients?limit=3")).body
    const page2 = (await client.get(`/patients?limit=3&cursor=${page1.nextCursor}`)).body
    expect(page1.items).toHaveLength(3)
    expect(page2.items).toHaveLength(2)
    expect(page2.nextCursor).toBeNull()
  })

  it("paginates with page numbers and a total", async () => {
    const { client } = await signupOwner(app)
    for (let i = 0; i < 5; i++)
      await client.post("/patients", { firstName: `Numara${i}`, lastName: "Test" })
    const page1 = (await client.get("/patients?limit=2&page=1")).body
    const page3 = (await client.get("/patients?limit=2&page=3")).body
    expect(page1).toMatchObject({ total: 5 })
    expect(page1.items.map((p: { firstName: string }) => p.firstName)).toEqual([
      "Numara4",
      "Numara3",
    ])
    expect(page3.items.map((p: { firstName: string }) => p.firstName)).toEqual(["Numara0"])
    expect(page3.nextCursor).toBeNull()
    const found = (await client.get("/patients?q=numara2&page=1")).body
    expect(found.total).toBe(1)
  })
})
