import { Injectable } from "@nestjs/common"
import { eq } from "drizzle-orm"
import {
  patientSchema,
  type ImportAppointmentsInput,
  type ImportPatientRow,
  type ImportPatientsInput,
  type ImportResult,
  type ImportRowResult,
} from "@clinic/contracts"
import { clinics } from "@clinic/db"
import { AppointmentsService } from "../appointments/appointments.service.js"
import { localToInstant } from "../assistant/time.js"
import type { ClinicScopedActor } from "../common/actor.js"
import { normalizePhone } from "../common/phone.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { PatientsService } from "../patients/patients.service.js"

/** Thrown inside a dry run's transaction so nothing it wrote is kept. */
class DryRun extends Error {
  constructor(readonly result: ImportResult) {
    super("dry run")
  }
}

/** "Ayşe Nur Yılmaz" → first "Ayşe Nur", last "Yılmaz". */
export function splitName(full: string): { firstName: string; lastName: string } | null {
  const parts = full.trim().split(/\s+/)
  if (parts.length < 2) return null
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1)! }
}

function phoneOrNull(raw: string | undefined): string | null {
  try {
    return normalizePhone(raw)
  } catch {
    return null
  }
}

/** First field zod complains about, as an error code the web maps to text. */
function invalid(error: { issues: { path: PropertyKey[] }[] }) {
  const field = String(error.issues[0]?.path[0] ?? "")
  return { code: `INVALID_${field.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`, field }
}

const summarize = (rows: ImportRowResult[], patientsCreated?: number): ImportResult => ({
  created: rows.filter((r) => r.status === "created").length,
  duplicates: rows.filter((r) => r.status === "duplicate").length,
  failed: rows.filter((r) => r.status === "failed").length,
  ...(patientsCreated !== undefined ? { patientsCreated } : {}),
  rows,
})

/**
 * Moving from another program (K-036): patients, then their appointments.
 * Every row gets its own savepoint, so a bad row is reported and skipped
 * while the rest of the batch is saved. A dry run does the same work and
 * rolls everything back, which gives an exact preview.
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly patients: PatientsService,
    private readonly appointments: AppointmentsService,
  ) {}

  patientsBatch(actor: ClinicScopedActor, input: ImportPatientsInput): Promise<ImportResult> {
    return this.run(actor, input.dryRun, async (tx) => {
      const rows: ImportRowResult[] = []
      for (const [index, row] of input.rows.entries()) {
        rows.push(await this.patientRow(tx, actor, index, row))
      }
      const result = summarize(rows)
      await this.audit.record(tx, actor, {
        action: "import.patients",
        meta: { created: result.created, duplicates: result.duplicates, failed: result.failed },
      })
      return result
    })
  }

  async appointmentsBatch(
    actor: ClinicScopedActor,
    input: ImportAppointmentsInput,
  ): Promise<ImportResult> {
    const result = await this.appointmentsBatchTx(actor, input)
    if (!input.dryRun && result.created) this.appointments.notifyChanged(actor)
    return result
  }

  private appointmentsBatchTx(
    actor: ClinicScopedActor,
    input: ImportAppointmentsInput,
  ): Promise<ImportResult> {
    return this.run(actor, input.dryRun, async (tx) => {
      const [clinic] = await tx
        .select({ timezone: clinics.timezone })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId))
      const tz = clinic?.timezone ?? "Europe/Istanbul"
      const refs = await this.appointments.importRefs(
        tx,
        [...new Set(input.rows.map((r) => r.unitId))],
        [...new Set(input.rows.flatMap((r) => (r.doctorId ? [r.doctorId] : [])))],
      )
      const now = Date.now()
      let patientsCreated = 0
      const rows: ImportRowResult[] = []
      for (const [index, row] of input.rows.entries()) {
        const fail = (code: string, field?: string): ImportRowResult => ({
          index,
          status: "failed",
          code,
          ...(field ? { field } : {}),
        })
        const branchId = refs.unitBranch.get(row.unitId)
        if (!branchId) {
          rows.push(fail("INVALID_UNIT", "unitId"))
          continue
        }
        if (row.doctorId && !refs.doctors.has(row.doctorId)) {
          rows.push(fail("INVALID_DOCTOR", "doctorId"))
          continue
        }
        const result = await this.savepoint(tx, index, async () => {
          // A bad number only weakens the match; the name may still find the patient.
          const phone = phoneOrNull(row.patientPhone)
          const name = row.patientName ? splitName(row.patientName) : null
          let patient = await this.patients.findExisting(tx, {
            externalRef: row.patientRef,
            phoneE164: phone,
            ...(name ?? {}),
          })
          if (!patient) {
            if (!input.createMissingPatients || !name) return fail("PATIENT_NOT_FOUND", "patient")
            const created = await this.patients.insert(
              tx,
              actor,
              { ...name, phone: phone ?? undefined, externalRef: row.patientRef },
              true,
            )
            patientsCreated++
            patient = { id: created.id, by: "ref" }
          }
          const startsAt = localToInstant(row.start.slice(0, 16), tz)
          const endsAt = new Date(startsAt.getTime() + row.durationMinutes * 60_000)
          const saved = await this.appointments.insertImported(tx, actor, {
            patientId: patient.id,
            branchId,
            unitId: row.unitId,
            doctorId: row.doctorId ?? null,
            startsAt,
            endsAt,
            status: row.status ?? (endsAt.getTime() < now ? "completed" : "scheduled"),
            title: row.title,
            notes: row.notes,
          })
          return {
            index,
            status: saved.duplicate ? "duplicate" : "created",
            id: saved.id,
          } satisfies ImportRowResult
        })
        rows.push(result)
      }
      const result = summarize(rows, patientsCreated)
      await this.audit.record(tx, actor, {
        action: "import.appointments",
        meta: {
          created: result.created,
          duplicates: result.duplicates,
          failed: result.failed,
          patientsCreated,
        },
      })
      return result
    })
  }

  private async patientRow(
    tx: Tx,
    actor: ClinicScopedActor,
    index: number,
    row: ImportPatientRow,
  ): Promise<ImportRowResult> {
    const { ref, ...fields } = row
    const parsed = patientSchema.safeParse(fields)
    if (!parsed.success) return { index, status: "failed", ...invalid(parsed.error) }
    let phone: string | null
    try {
      phone = normalizePhone(parsed.data.phone)
    } catch {
      return { index, status: "failed", code: "INVALID_PHONE", field: "phone" }
    }
    return this.savepoint(tx, index, async () => {
      const existing = await this.patients.findExisting(tx, {
        externalRef: ref,
        nationalId: parsed.data.nationalId,
        phoneE164: phone,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
      })
      if (existing) return { index, status: "duplicate", code: existing.by, id: existing.id }
      const p = await this.patients.insert(tx, actor, { ...parsed.data, externalRef: ref }, true)
      return { index, status: "created", id: p.id }
    })
  }

  /** A failing row rolls back only itself. */
  private async savepoint(
    tx: Tx,
    index: number,
    fn: () => Promise<ImportRowResult>,
  ): Promise<ImportRowResult> {
    try {
      return await tx.transaction(fn)
    } catch (e) {
      const code = (e as { response?: { code?: string } }).response?.code
      if (code) return { index, status: "failed", code }
      throw e
    }
  }

  private async run(
    actor: ClinicScopedActor,
    dryRun: boolean,
    fn: (tx: Tx) => Promise<ImportResult>,
  ): Promise<ImportResult> {
    try {
      return await this.db.tx(actor, async (tx) => {
        const result = await fn(tx)
        if (dryRun) throw new DryRun(result)
        return result
      })
    } catch (e) {
      if (e instanceof DryRun) return e.result
      throw e
    }
  }
}
