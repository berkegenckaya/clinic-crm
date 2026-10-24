import { ConflictException, Injectable } from "@nestjs/common"
import { aliasedTable, and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm"
import type {
  CreateAppointmentInput,
  ListAppointmentsInput,
  UpdateAppointmentInput,
} from "@clinic/contracts"
import {
  animalProfiles,
  appointments,
  clients,
  clinics,
  memberships,
  patients,
  units,
  users,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx, withoutOwnScope } from "../db/db.service.js"
import { RealtimeService } from "../realtime/realtime.service.js"

/** Statuses that occupy the chair/doctor; cancelled and no-show free the slot. */
const BLOCKING = ["scheduled", "arrived", "completed"] as const
/** Statuses still waiting for an outcome; past ones show on the dashboard (K-053). */
const OPEN = ["scheduled", "arrived"] as const
/** How far back the dashboard looks for appointments left open. */
const OPEN_DAYS = 60
/** Roles that can be the treating doctor of an appointment. */
const TREATING_ROLES = ["owner", "admin", "doctor"] as const

const doctorUser = aliasedTable(users, "doctor_user")

const columns = {
  id: appointments.id,
  branchId: appointments.branchId,
  unitId: appointments.unitId,
  doctorId: appointments.doctorId,
  doctorName: doctorUser.fullName,
  patientId: appointments.patientId,
  patient: {
    fileNo: patients.fileNo,
    firstName: patients.firstName,
    lastName: patients.lastName,
    phoneE164: patients.phoneE164,
  },
  /**
   * Veterinary clinics (K-045, K-053); null for dental patients. Kept outside
   * `patient` so the assistant tools, which pass `patient` to the model, do not
   * send the owner's name.
   */
  animal: { species: animalProfiles.species },
  owner: { kind: clients.kind, firstName: clients.firstName, lastName: clients.lastName },
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  status: appointments.status,
  title: appointments.title,
  notes: appointments.notes,
  version: appointments.version,
  createdAt: appointments.createdAt,
}

type Slot = {
  unitId: string
  patientId: string
  doctorId: string | null
  startsAt: Date
  endsAt: Date
  excludeId?: string
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Runs a calendar write and tells open calendars once it committed (K-038). */
  private async changed<T extends { branchId: string } | void>(
    actor: ClinicScopedActor,
    work: Promise<T>,
  ): Promise<T> {
    const result = await work
    this.realtime.publish(actor.clinicId, {
      type: "appointments",
      branchId: result ? result.branchId : undefined,
    })
    return result
  }

  private select(tx: Tx) {
    return tx
      .select(columns)
      .from(appointments)
      .innerJoin(
        patients,
        and(eq(patients.clinicId, appointments.clinicId), eq(patients.id, appointments.patientId)),
      )
      .leftJoin(animalProfiles, eq(animalProfiles.patientId, patients.id))
      .leftJoin(
        clients,
        and(eq(clients.clinicId, patients.clinicId), eq(clients.id, patients.clientId)),
      )
      .leftJoin(
        memberships,
        and(
          eq(memberships.clinicId, appointments.clinicId),
          eq(memberships.id, appointments.doctorId),
        ),
      )
      .leftJoin(doctorUser, eq(doctorUser.id, memberships.userId))
  }

  list(actor: ClinicScopedActor, input: ListAppointmentsInput) {
    return this.db.tx(actor, (tx) =>
      this.select(tx)
        .where(
          and(
            lt(appointments.startsAt, new Date(input.to)),
            gt(appointments.endsAt, new Date(input.from)),
            isNull(patients.deletedAt),
            input.branchId ? eq(appointments.branchId, input.branchId) : undefined,
            input.patientId ? eq(appointments.patientId, input.patientId) : undefined,
          ),
        )
        .orderBy(asc(appointments.startsAt))
        .limit(2000),
    )
  }

  /**
   * Occupied slots without patient data, for doctors limited to their own
   * patients (K-037): the calendar shows other bookings as "busy".
   */
  busy(actor: ClinicScopedActor, input: ListAppointmentsInput) {
    return this.db.tx(actor, (tx) =>
      withoutOwnScope(tx, () =>
        tx
          .select({
            id: appointments.id,
            unitId: appointments.unitId,
            doctorId: appointments.doctorId,
            startsAt: appointments.startsAt,
            endsAt: appointments.endsAt,
          })
          .from(appointments)
          .where(
            and(
              inArray(appointments.status, [...BLOCKING]),
              lt(appointments.startsAt, new Date(input.to)),
              gt(appointments.endsAt, new Date(input.from)),
              input.branchId ? eq(appointments.branchId, input.branchId) : undefined,
            ),
          )
          .orderBy(asc(appointments.startsAt))
          .limit(2000),
      ),
    )
  }

  /**
   * Appointments of earlier days nobody marked as attended or missed (K-053),
   * newest first. Today's stay on the day briefing.
   */
  open(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const [c] = await tx
        .select({ tz: clinics.timezone })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId))
      const today = sql`(date_trunc('day', now() at time zone ${c!.tz}) at time zone ${c!.tz})`
      return this.select(tx)
        .where(
          and(
            inArray(appointments.status, [...OPEN]),
            lt(appointments.startsAt, today),
            gt(appointments.startsAt, sql`now() - make_interval(days => ${OPEN_DAYS})`),
            isNull(patients.deletedAt),
          ),
        )
        .orderBy(desc(appointments.startsAt))
        .limit(200)
    })
  }

  get(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [a] = await this.select(tx).where(eq(appointments.id, id))
      if (!a) throw notFound()
      return a
    })
  }

  create(actor: ClinicScopedActor, input: CreateAppointmentInput) {
    return this.changed(actor, this.createTx(actor, input))
  }

  private createTx(actor: ClinicScopedActor, input: CreateAppointmentInput) {
    return this.db.tx(actor, async (tx) => {
      const unit = await this.unit(tx, input.unitId)
      await this.assertPatient(tx, input.patientId)
      if (input.doctorId) await this.assertDoctor(tx, input.doctorId)
      const slot: Slot = {
        unitId: unit.id,
        patientId: input.patientId,
        doctorId: input.doctorId ?? null,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
      }
      if (!input.force) await this.assertFree(tx, slot)

      const [a] = await tx
        .insert(appointments)
        .values({
          clinicId: actor.clinicId,
          branchId: unit.branchId,
          unitId: unit.id,
          patientId: input.patientId,
          doctorId: slot.doctorId,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          title: input.title || null,
          notes: input.notes || null,
          createdBy: actor.userId,
        })
        .returning({ id: appointments.id })
      await this.audit.record(tx, actor, {
        action: "appointment.create",
        entityType: "appointment",
        entityId: a!.id,
        patientId: input.patientId,
        meta: { forced: !!input.force },
      })
      const [view] = await this.select(tx).where(eq(appointments.id, a!.id))
      return view!
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateAppointmentInput) {
    return this.changed(actor, this.updateTx(actor, id, input))
  }

  private updateTx(actor: ClinicScopedActor, id: string, input: UpdateAppointmentInput) {
    return this.db.tx(actor, async (tx) => {
      const [current] = await tx.select().from(appointments).where(eq(appointments.id, id))
      if (!current) throw notFound()
      if (current.version !== input.version) throw conflict("VERSION_CONFLICT")

      const unit = input.unitId ? await this.unit(tx, input.unitId) : null
      if (input.doctorId) await this.assertDoctor(tx, input.doctorId)
      const slot: Slot = {
        unitId: unit?.id ?? current.unitId,
        patientId: current.patientId,
        doctorId: input.doctorId === undefined ? current.doctorId : input.doctorId,
        startsAt: input.startsAt ? new Date(input.startsAt) : current.startsAt,
        endsAt: input.endsAt ? new Date(input.endsAt) : current.endsAt,
        excludeId: id,
      }
      if (slot.endsAt <= slot.startsAt) throw badRequest("VALIDATION_FAILED")
      const status = input.status ?? current.status
      const moved =
        slot.unitId !== current.unitId ||
        slot.doctorId !== current.doctorId ||
        slot.startsAt.getTime() !== current.startsAt.getTime() ||
        slot.endsAt.getTime() !== current.endsAt.getTime() ||
        (status !== current.status && (BLOCKING as readonly string[]).includes(status))
      if (moved && !input.force && (BLOCKING as readonly string[]).includes(status))
        await this.assertFree(tx, slot)

      const [a] = await tx
        .update(appointments)
        .set({
          branchId: unit?.branchId,
          unitId: unit?.id,
          doctorId: input.doctorId,
          startsAt: input.startsAt ? slot.startsAt : undefined,
          endsAt: input.endsAt ? slot.endsAt : undefined,
          status: input.status,
          title: input.title === undefined ? undefined : input.title || null,
          notes: input.notes === undefined ? undefined : input.notes || null,
          version: sql`${appointments.version} + 1`,
        })
        .where(and(eq(appointments.id, id), eq(appointments.version, input.version)))
        .returning({ id: appointments.id })
      if (!a) throw conflict("VERSION_CONFLICT")
      await this.audit.record(tx, actor, {
        action: "appointment.update",
        entityType: "appointment",
        entityId: id,
        patientId: current.patientId,
        meta: {
          fields: Object.keys(input).filter((k) => k !== "version" && k !== "force"),
          status: input.status ?? null,
          forced: !!input.force,
        },
      })
      const [view] = await this.select(tx).where(eq(appointments.id, id))
      return view!
    })
  }

  remove(actor: ClinicScopedActor, id: string) {
    return this.changed(actor, this.removeTx(actor, id))
  }

  /** Tells open calendars about writes made outside this service's methods (import). */
  notifyChanged(actor: ClinicScopedActor) {
    this.realtime.publish(actor.clinicId, { type: "appointments" })
  }

  private removeTx(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [a] = await tx
        .delete(appointments)
        .where(eq(appointments.id, id))
        .returning({ id: appointments.id, patientId: appointments.patientId })
      if (!a) throw notFound()
      await this.audit.record(tx, actor, {
        action: "appointment.delete",
        entityType: "appointment",
        entityId: id,
        patientId: a.patientId,
      })
    })
  }

  // --- import (K-036) ---------------------------------------------------------

  /** Branch of each usable unit and the usable doctors among the given ids. */
  async importRefs(tx: Tx, unitIds: string[], doctorIds: string[]) {
    const us = unitIds.length
      ? await tx
          .select({ id: units.id, branchId: units.branchId })
          .from(units)
          .where(and(inArray(units.id, unitIds), eq(units.isActive, true)))
      : []
    const ds = doctorIds.length
      ? await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(
            and(
              inArray(memberships.id, doctorIds),
              eq(memberships.isActive, true),
              inArray(memberships.role, [...TREATING_ROLES]),
            ),
          )
      : []
    return {
      unitBranch: new Map(us.map((u) => [u.id, u.branchId])),
      doctors: new Set(ds.map((d) => d.id)),
    }
  }

  /**
   * One imported appointment. Overlaps are allowed (history from the old
   * program); the same patient at the same start counts as already imported.
   */
  async insertImported(
    tx: Tx,
    actor: ClinicScopedActor,
    row: {
      patientId: string
      branchId: string
      unitId: string
      doctorId: string | null
      startsAt: Date
      endsAt: Date
      status: (typeof appointments.$inferInsert)["status"]
      title?: string
      notes?: string
    },
  ): Promise<{ id: string; duplicate: boolean }> {
    const [same] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(eq(appointments.patientId, row.patientId), eq(appointments.startsAt, row.startsAt)),
      )
    if (same) return { id: same.id, duplicate: true }
    const [a] = await tx
      .insert(appointments)
      .values({
        clinicId: actor.clinicId,
        ...row,
        title: row.title || null,
        notes: row.notes || null,
        createdBy: actor.userId,
      })
      .returning({ id: appointments.id })
    await this.audit.record(tx, actor, {
      action: "appointment.create",
      entityType: "appointment",
      entityId: a!.id,
      patientId: row.patientId,
      meta: { imported: true },
    })
    return { id: a!.id, duplicate: false }
  }

  private async unit(tx: Tx, unitId: string) {
    const [u] = await tx
      .select({ id: units.id, branchId: units.branchId, isActive: units.isActive })
      .from(units)
      .where(eq(units.id, unitId))
    if (!u?.isActive) throw badRequest("INVALID_UNIT")
    return u
  }

  private async assertPatient(tx: Tx, patientId: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)))
    if (!p) throw badRequest("INVALID_PATIENT")
  }

  private async assertDoctor(tx: Tx, membershipId: string) {
    const [m] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.id, membershipId),
          eq(memberships.isActive, true),
          inArray(memberships.role, [...TREATING_ROLES]),
        ),
      )
    if (!m) throw badRequest("INVALID_DOCTOR")
  }

  /**
   * Overlaps are allowed but never silent (K-019): without `force` the API
   * answers 409 with the clashing appointments so the UI can ask the user.
   */
  private async assertFree(tx: Tx, slot: Slot) {
    const clashes = await withoutOwnScope(tx, () => this.findClashes(tx, slot))
    if (clashes.length) {
      throw new ConflictException({
        code: "APPOINTMENT_OVERLAP",
        conflicts: clashes.map((c) => ({
          ...c,
          unit: c.unitId === slot.unitId,
          doctor: !!slot.doctorId && c.doctorId === slot.doctorId,
          patient: c.patientId === slot.patientId,
        })),
      })
    }
  }

  private findClashes(tx: Tx, slot: Slot) {
    return tx
      .select({
        id: appointments.id,
        unitId: appointments.unitId,
        doctorId: appointments.doctorId,
        patientId: appointments.patientId,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
      })
      .from(appointments)
      .where(
        and(
          inArray(appointments.status, [...BLOCKING]),
          lt(appointments.startsAt, slot.endsAt),
          gt(appointments.endsAt, slot.startsAt),
          slot.excludeId ? ne(appointments.id, slot.excludeId) : undefined,
          or(
            eq(appointments.unitId, slot.unitId),
            eq(appointments.patientId, slot.patientId),
            slot.doctorId ? eq(appointments.doctorId, slot.doctorId) : undefined,
          ),
        ),
      )
      .limit(10)
  }
}
