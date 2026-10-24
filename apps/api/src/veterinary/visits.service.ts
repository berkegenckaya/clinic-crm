import { Injectable } from "@nestjs/common"
import { and, desc, eq, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm"
import {
  EXAM_CATALOG_NAME,
  type ClinicalVisit,
  type Prescription,
  type PrescriptionInput,
  type UpdatePrescriptionInput,
  type UpdateVisitInput,
  type VisitInput,
} from "@clinic/contracts"
import {
  clinicalVisits,
  clinics,
  memberships,
  patients,
  prescriptions,
  treatmentCatalog,
  treatmentPlanItems,
  users,
  type PrescriptionLine,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { AuditService } from "../audit/audit.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { today } from "../finance/finance.service.js"

/** A visit may be entered a little ahead of the server clock, not later. */
const CLOCK_SKEW_MS = 5 * 60_000
/** Diagnoses offered while typing. */
const DIAGNOSIS_SUGGESTIONS = 50

const invalidDoctor = (fk: string) => (e: unknown) => {
  if (isForeignKeyViolation(e, fk)) throw badRequest("INVALID_DOCTOR")
  throw e
}

const blank = (v: string | null | undefined) => (v === undefined ? undefined : v || null)

const line = (l: {
  name: string
  inventoryItemId?: string | null
  dose?: string | null
  frequency?: string | null
  duration?: string | null
  instructions?: string | null
}): PrescriptionLine => ({
  name: l.name,
  inventoryItemId: l.inventoryItemId ?? null,
  dose: l.dose || null,
  frequency: l.frequency || null,
  duration: l.duration || null,
  instructions: l.instructions || null,
})

/**
 * Veterinary examinations and prescriptions (V3a, K-051). A visit holds the
 * SOAP notes and vital signs; its fee is a performed service line, and the
 * prescriptions and applications given during it point back to it.
 */
@Injectable()
export class VisitsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly clinical: ClinicalService,
  ) {}

  // --- visits -------------------------------------------------------------------

  list(actor: ClinicScopedActor, patientId: string): Promise<ClinicalVisit[]> {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      return this.visitRows(tx, eq(clinicalVisits.patientId, patientId))
    })
  }

  /** With `charge`, the clinic's examination service is added as performed. */
  create(actor: ClinicScopedActor, patientId: string, input: VisitInput) {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      const visitedAt = input.visitedAt ? new Date(input.visitedAt) : new Date()
      if (visitedAt.getTime() > Date.now() + CLOCK_SKEW_MS) throw badRequest("INVALID_DATE")
      const doctorId = input.doctorId ?? actor.membershipId
      const catalogId = input.charge ? await this.examCatalogId(tx, actor) : null
      const fee = catalogId
        ? await this.clinical.addServiceIn(tx, actor, patientId, { catalogId, doctorId })
        : null
      const [v] = await tx
        .insert(clinicalVisits)
        .values({
          ...this.visitValues(input),
          clinicId: actor.clinicId,
          patientId,
          visitedAt,
          doctorId,
          planItemId: fee?.id ?? null,
          createdBy: actor.userId,
        })
        .returning({ id: clinicalVisits.id })
        .catch(invalidDoctor("clinical_visits_doctor_fk"))
      await this.audit.record(tx, actor, {
        action: "visit.create",
        entityType: "visit",
        entityId: v!.id,
        patientId,
        meta: { charged: !!fee },
      })
      return (await this.visitRows(tx, eq(clinicalVisits.id, v!.id)))[0]!
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateVisitInput) {
    return this.db.tx(actor, async (tx) => {
      const current = await this.visit(tx, id)
      const visitedAt = input.visitedAt ? new Date(input.visitedAt) : undefined
      if (visitedAt && visitedAt.getTime() > Date.now() + CLOCK_SKEW_MS)
        throw badRequest("INVALID_DATE")
      await tx
        .update(clinicalVisits)
        .set({ ...this.visitValues(input), visitedAt, doctorId: input.doctorId })
        .where(eq(clinicalVisits.id, id))
        .catch(invalidDoctor("clinical_visits_doctor_fk"))
      await this.audit.record(tx, actor, {
        action: "visit.update",
        entityType: "visit",
        entityId: id,
        patientId: current.patientId,
        meta: { fields: Object.keys(input) },
      })
      return (await this.visitRows(tx, eq(clinicalVisits.id, id)))[0]!
    })
  }

  /**
   * A visit entered by mistake: its fee is cancelled; prescriptions and
   * applications stay on the animal's record, unlinked (FK set null).
   */
  remove(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const v = await this.visit(tx, id)
      const cancelled = v.planItemId ? await this.cancelFee(tx, actor, v.planItemId) : false
      await tx.delete(clinicalVisits).where(eq(clinicalVisits.id, id))
      await this.audit.record(tx, actor, {
        action: "visit.delete",
        entityType: "visit",
        entityId: id,
        patientId: v.patientId,
        meta: { cancelledCharge: cancelled },
      })
    })
  }

  /** The clinic's most used diagnoses, for the diagnosis field's suggestions. */
  diagnoses(actor: ClinicScopedActor): Promise<string[]> {
    return this.db.tx(actor, async (tx) => {
      const rows = await tx
        .select({ diagnosis: clinicalVisits.diagnosis })
        .from(clinicalVisits)
        .where(isNotNull(clinicalVisits.diagnosis))
        .groupBy(clinicalVisits.diagnosis)
        .orderBy(desc(sql`count(*)`), desc(sql`max(${clinicalVisits.visitedAt})`))
        .limit(DIAGNOSIS_SUGGESTIONS)
      return rows.map((r) => r.diagnosis!)
    })
  }

  // --- prescriptions ------------------------------------------------------------

  prescriptions(actor: ClinicScopedActor, patientId: string): Promise<Prescription[]> {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      return this.prescriptionRows(tx, eq(prescriptions.patientId, patientId))
    })
  }

  createPrescription(actor: ClinicScopedActor, patientId: string, input: PrescriptionInput) {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      if (input.visitId) {
        const visit = await this.visit(tx, input.visitId).catch(() => null)
        if (visit?.patientId !== patientId) throw badRequest("INVALID_VISIT")
      }
      const day = today(await this.timeZone(tx, actor))
      const issuedOn = input.issuedOn ?? day
      if (issuedOn > day) throw badRequest("INVALID_DATE")
      const [rx] = await tx
        .insert(prescriptions)
        .values({
          clinicId: actor.clinicId,
          patientId,
          visitId: input.visitId ?? null,
          doctorId: input.doctorId ?? actor.membershipId,
          issuedOn,
          items: input.items.map(line),
          notes: input.notes || null,
          createdBy: actor.userId,
        })
        .returning({ id: prescriptions.id })
        .catch(invalidDoctor("prescriptions_doctor_fk"))
      await this.audit.record(tx, actor, {
        action: "prescription.create",
        entityType: "prescription",
        entityId: rx!.id,
        patientId,
        meta: { lines: input.items.length },
      })
      return (await this.prescriptionRows(tx, eq(prescriptions.id, rx!.id)))[0]!
    })
  }

  updatePrescription(actor: ClinicScopedActor, id: string, input: UpdatePrescriptionInput) {
    return this.db.tx(actor, async (tx) => {
      const [current] = await tx
        .select({ patientId: prescriptions.patientId })
        .from(prescriptions)
        .where(eq(prescriptions.id, id))
      if (!current) throw notFound()
      if (input.issuedOn && input.issuedOn > today(await this.timeZone(tx, actor)))
        throw badRequest("INVALID_DATE")
      await tx
        .update(prescriptions)
        .set({
          issuedOn: input.issuedOn,
          doctorId: input.doctorId,
          items: input.items?.map(line),
          notes: blank(input.notes),
        })
        .where(eq(prescriptions.id, id))
        .catch(invalidDoctor("prescriptions_doctor_fk"))
      await this.audit.record(tx, actor, {
        action: "prescription.update",
        entityType: "prescription",
        entityId: id,
        patientId: current.patientId,
        meta: { fields: Object.keys(input) },
      })
      return (await this.prescriptionRows(tx, eq(prescriptions.id, id)))[0]!
    })
  }

  removePrescription(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [rx] = await tx
        .delete(prescriptions)
        .where(eq(prescriptions.id, id))
        .returning({ patientId: prescriptions.patientId })
      if (!rx) throw notFound()
      await this.audit.record(tx, actor, {
        action: "prescription.delete",
        entityType: "prescription",
        entityId: id,
        patientId: rx.patientId,
      })
    })
  }

  // --- helpers ------------------------------------------------------------------

  private visitValues(input: UpdateVisitInput) {
    return {
      weightKg: input.weightKg,
      temperatureC: input.temperatureC,
      heartRate: input.heartRate,
      respiratoryRate: input.respiratoryRate,
      bodyCondition: input.bodyCondition,
      complaint: blank(input.complaint),
      findings: blank(input.findings),
      diagnosis: blank(input.diagnosis),
      plan: blank(input.plan),
    }
  }

  /**
   * The examination service: the clinic's setting, or else the price list's
   * "Muayene". An inactive or missing service charges nothing.
   */
  private async examCatalogId(tx: Tx, actor: ClinicScopedActor) {
    const [clinic] = await tx
      .select({ settings: clinics.settings })
      .from(clinics)
      .where(eq(clinics.id, actor.clinicId))
    const setting = clinic!.settings.examCatalogId
    if (setting === null) return null
    const [c] = await tx
      .select({ id: treatmentCatalog.id })
      .from(treatmentCatalog)
      .where(
        and(
          setting ? eq(treatmentCatalog.id, setting) : eq(treatmentCatalog.name, EXAM_CATALOG_NAME),
          eq(treatmentCatalog.isActive, true),
        ),
      )
      .limit(1)
    return c?.id ?? null
  }

  private async cancelFee(tx: Tx, actor: ClinicScopedActor, planItemId: string) {
    const [item] = await tx
      .select({ status: treatmentPlanItems.status })
      .from(treatmentPlanItems)
      .where(eq(treatmentPlanItems.id, planItemId))
    if (item?.status !== "done") return false
    await this.clinical.updateItemIn(tx, actor, planItemId, { status: "cancelled" })
    return true
  }

  private async visitRows(tx: Tx, where: SQL): Promise<ClinicalVisit[]> {
    const rows = await tx
      .select({
        id: clinicalVisits.id,
        patientId: clinicalVisits.patientId,
        visitedAt: clinicalVisits.visitedAt,
        doctorId: clinicalVisits.doctorId,
        doctorName: users.fullName,
        weightKg: clinicalVisits.weightKg,
        temperatureC: clinicalVisits.temperatureC,
        heartRate: clinicalVisits.heartRate,
        respiratoryRate: clinicalVisits.respiratoryRate,
        bodyCondition: clinicalVisits.bodyCondition,
        complaint: clinicalVisits.complaint,
        findings: clinicalVisits.findings,
        diagnosis: clinicalVisits.diagnosis,
        plan: clinicalVisits.plan,
        feeId: treatmentPlanItems.id,
        feeName: treatmentPlanItems.name,
        feePrice: treatmentPlanItems.price,
        feeDiscount: treatmentPlanItems.discount,
        createdAt: clinicalVisits.createdAt,
      })
      .from(clinicalVisits)
      .leftJoin(
        treatmentPlanItems,
        and(
          eq(treatmentPlanItems.id, clinicalVisits.planItemId),
          ne(treatmentPlanItems.status, "cancelled"),
        ),
      )
      .leftJoin(
        memberships,
        and(
          eq(memberships.clinicId, clinicalVisits.clinicId),
          eq(memberships.id, clinicalVisits.doctorId),
        ),
      )
      .leftJoin(users, eq(users.id, memberships.userId))
      .where(where)
      .orderBy(desc(clinicalVisits.visitedAt), desc(clinicalVisits.id))
    return rows.map(({ feeId, feeName, feePrice, feeDiscount, visitedAt, createdAt, ...r }) => ({
      ...r,
      visitedAt: visitedAt.toISOString(),
      fee: feeId ? { id: feeId, name: feeName!, price: feePrice! - (feeDiscount ?? 0) } : null,
      createdAt: createdAt.toISOString(),
    }))
  }

  private async prescriptionRows(tx: Tx, where: SQL): Promise<Prescription[]> {
    const rows = await tx
      .select({
        id: prescriptions.id,
        patientId: prescriptions.patientId,
        visitId: prescriptions.visitId,
        doctorId: prescriptions.doctorId,
        doctorName: users.fullName,
        issuedOn: prescriptions.issuedOn,
        items: prescriptions.items,
        notes: prescriptions.notes,
        createdAt: prescriptions.createdAt,
      })
      .from(prescriptions)
      .leftJoin(
        memberships,
        and(
          eq(memberships.clinicId, prescriptions.clinicId),
          eq(memberships.id, prescriptions.doctorId),
        ),
      )
      .leftJoin(users, eq(users.id, memberships.userId))
      .where(where)
      .orderBy(desc(prescriptions.issuedOn), desc(prescriptions.id))
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
  }

  private async visit(tx: Tx, id: string) {
    const [v] = await tx.select().from(clinicalVisits).where(eq(clinicalVisits.id, id))
    if (!v) throw notFound()
    return v
  }

  private async patient(tx: Tx, id: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }

  private async timeZone(tx: Tx, actor: ClinicScopedActor) {
    const [c] = await tx
      .select({ tz: clinics.timezone })
      .from(clinics)
      .where(eq(clinics.id, actor.clinicId))
    return c!.tz
  }
}
