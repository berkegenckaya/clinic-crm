import { Injectable } from "@nestjs/common"
import {
  aliasedTable,
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  sql,
  type SQL,
} from "drizzle-orm"
import type {
  UnscheduledTreatmentPatient,
  AddPlanItemsInput,
  AddServiceInput,
  FindingInput,
  ListPlanItemsInput,
  PlanDiscountInput,
  TreatmentPlanInput,
  UpdateFindingInput,
  UpdatePlanItemInput,
  UpdateTreatmentPlanInput,
  TreatmentEffect,
  TreatmentScope,
  ToothSurface,
} from "@clinic/contracts"
import {
  memberships,
  patients,
  toothFindings,
  treatmentCatalog,
  treatmentPlanItems,
  treatmentPlans,
  users,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { InventoryService } from "../inventory/inventory.service.js"

/** Roles that can be the responsible doctor of a plan. */
const TREATING_ROLES = ["owner", "admin", "doctor"] as const

const findingColumns = {
  id: toothFindings.id,
  tooth: toothFindings.tooth,
  surfaces: toothFindings.surfaces,
  kind: toothFindings.kind,
  notes: toothFindings.notes,
  createdAt: toothFindings.createdAt,
}

const itemColumns = {
  id: treatmentPlanItems.id,
  planId: treatmentPlanItems.planId,
  catalogId: treatmentPlanItems.catalogId,
  name: treatmentPlanItems.name,
  tooth: treatmentPlanItems.tooth,
  surfaces: treatmentPlanItems.surfaces,
  jaw: treatmentPlanItems.jaw,
  price: treatmentPlanItems.price,
  discount: treatmentPlanItems.discount,
  currency: treatmentPlanItems.currency,
  status: treatmentPlanItems.status,
  doneAt: treatmentPlanItems.doneAt,
  effect: treatmentPlanItems.effect,
  notes: treatmentPlanItems.notes,
}

const doneMember = aliasedTable(memberships, "done_member")
const doneUser = aliasedTable(users, "done_user")
/** Item columns plus who performed it (history). Needs the joins in itemsWithDoneBy(). */
const itemViewColumns = { ...itemColumns, doneByName: doneUser.fullName }

type EffectTarget = {
  id: string
  tooth: number | null
  surfaces: string[]
  effect: TreatmentEffect | null
}

/**
 * Odontogram findings and treatment plans (K-020). Plans: draft → approved /
 * rejected. Items can be marked done only in an approved plan; a rejected plan
 * is read-only until it is reopened as a draft.
 */
@Injectable()
export class ClinicalService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
  ) {}

  // --- findings -------------------------------------------------------------

  listFindings(actor: ClinicScopedActor, patientId: string) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId, notFound)
      return tx
        .select(findingColumns)
        .from(toothFindings)
        .where(eq(toothFindings.patientId, patientId))
        .orderBy(asc(toothFindings.tooth), asc(toothFindings.createdAt))
    })
  }

  createFinding(actor: ClinicScopedActor, patientId: string, input: FindingInput) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId, notFound)
      const [f] = await tx
        .insert(toothFindings)
        .values({
          clinicId: actor.clinicId,
          patientId,
          tooth: input.tooth,
          surfaces: input.surfaces,
          kind: input.kind,
          notes: input.notes || null,
          createdBy: actor.userId,
        })
        .returning(findingColumns)
      await this.audit.record(tx, actor, {
        action: "finding.create",
        entityType: "tooth_finding",
        entityId: f!.id,
        patientId,
      })
      return f!
    })
  }

  updateFinding(actor: ClinicScopedActor, id: string, input: UpdateFindingInput) {
    return this.db.tx(actor, async (tx) => {
      const [f] = await tx
        .update(toothFindings)
        .set({
          surfaces: input.surfaces,
          kind: input.kind,
          notes: input.notes === undefined ? undefined : input.notes || null,
        })
        .where(eq(toothFindings.id, id))
        .returning({ ...findingColumns, patientId: toothFindings.patientId })
      if (!f) throw notFound()
      await this.audit.record(tx, actor, {
        action: "finding.update",
        entityType: "tooth_finding",
        entityId: id,
        patientId: f.patientId,
        meta: { fields: Object.keys(input) },
      })
      return f
    })
  }

  removeFinding(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [f] = await tx
        .delete(toothFindings)
        .where(eq(toothFindings.id, id))
        .returning({ patientId: toothFindings.patientId })
      if (!f) throw notFound()
      await this.audit.record(tx, actor, {
        action: "finding.delete",
        entityType: "tooth_finding",
        entityId: id,
        patientId: f.patientId,
      })
    })
  }

  // --- plans ----------------------------------------------------------------

  listPlans(actor: ClinicScopedActor, patientId: string) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId, notFound)
      // The services record (K-045) is listed as services, not as a plan card.
      return this.plansView(
        tx,
        and(eq(treatmentPlans.patientId, patientId), eq(treatmentPlans.kind, "plan"))!,
      )
    })
  }

  getPlan(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      await this.plan(tx, id)
      return this.planView(tx, id)
    })
  }

  createPlan(actor: ClinicScopedActor, patientId: string, input: TreatmentPlanInput) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId, notFound)
      if (input.doctorId) await this.assertDoctor(tx, input.doctorId)
      const [p] = await tx
        .insert(treatmentPlans)
        .values({
          clinicId: actor.clinicId,
          patientId,
          name: input.name,
          doctorId: input.doctorId ?? null,
          notes: input.notes || null,
          createdBy: actor.userId,
        })
        .returning({ id: treatmentPlans.id })
      await this.audit.record(tx, actor, {
        action: "treatment_plan.create",
        entityType: "treatment_plan",
        entityId: p!.id,
        patientId,
      })
      return this.planView(tx, p!.id)
    })
  }

  updatePlan(actor: ClinicScopedActor, id: string, input: UpdateTreatmentPlanInput) {
    return this.db.tx(actor, async (tx) => {
      const current = await this.plan(tx, id, true)
      if (current.version !== input.version) throw conflict("VERSION_CONFLICT")
      if (input.doctorId) await this.assertDoctor(tx, input.doctorId)
      const status = input.status ?? current.status
      if (current.status === "approved" && status !== "approved" && (await this.hasDone(tx, id)))
        throw conflict("PLAN_HAS_DONE_ITEMS")

      const [p] = await tx
        .update(treatmentPlans)
        .set({
          name: input.name,
          doctorId: input.doctorId,
          notes: input.notes === undefined ? undefined : input.notes || null,
          status: input.status,
          approvedAt:
            status === current.status ? undefined : status === "approved" ? new Date() : null,
          version: sql`${treatmentPlans.version} + 1`,
        })
        .where(and(eq(treatmentPlans.id, id), eq(treatmentPlans.version, input.version)))
        .returning({ id: treatmentPlans.id })
      if (!p) throw conflict("VERSION_CONFLICT")
      await this.audit.record(tx, actor, {
        action: "treatment_plan.update",
        entityType: "treatment_plan",
        entityId: id,
        patientId: current.patientId,
        meta: {
          fields: Object.keys(input).filter((k) => k !== "version"),
          status: input.status ?? null,
        },
      })
      return this.planView(tx, id)
    })
  }

  removePlan(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const current = await this.plan(tx, id, true)
      if (await this.hasDone(tx, id)) throw conflict("PLAN_HAS_DONE_ITEMS")
      await tx.delete(treatmentPlans).where(eq(treatmentPlans.id, id))
      await this.audit.record(tx, actor, {
        action: "treatment_plan.delete",
        entityType: "treatment_plan",
        entityId: id,
        patientId: current.patientId,
      })
    })
  }

  // --- plan items -----------------------------------------------------------

  /** All plan lines of the clinic with patient and plan context (Tedaviler page). */
  /**
   * Accepted plans with planned lines whose patient has no upcoming
   * appointment (K-039), oldest acceptance first.
   */
  unscheduled(actor: ClinicScopedActor): Promise<UnscheduledTreatmentPatient[]> {
    return this.db.tx(actor, async (tx) => {
      const res = await tx.execute<{
        id: string
        file_no: number
        first_name: string
        last_name: string
        phone_e164: string | null
        plans: number
        items: number
        amount: string
        approved_at: Date | null
        doctor_id: string | null
        doctor_name: string | null
        last_visit: Date | null
      }>(sql`
        with open_items as (
          select tp.patient_id, tp.id as plan_id, tp.approved_at, tp.doctor_id,
                 i.price - i.discount as net
          from app.treatment_plan_items i
          join app.treatment_plans tp on tp.clinic_id = i.clinic_id and tp.id = i.plan_id
          where i.status = 'planned' and tp.status = 'approved'
        ), per_patient as (
          select patient_id,
                 count(distinct plan_id)::int as plans,
                 count(*)::int as items,
                 sum(net) as amount,
                 min(approved_at) as approved_at,
                 (array_agg(doctor_id order by approved_at desc nulls last))[1] as doctor_id
          from open_items group by patient_id
        )
        select p.id, p.file_no, p.first_name, p.last_name, p.phone_e164,
               pp.plans, pp.items, pp.amount, pp.approved_at, pp.doctor_id,
               u.full_name as doctor_name,
               (select max(a.starts_at) from app.appointments a
                 where a.patient_id = p.id and a.status = 'completed') as last_visit
        from per_patient pp
        join app.patients p on p.id = pp.patient_id and p.deleted_at is null
        left join app.memberships m on m.id = pp.doctor_id
        left join app.users u on u.id = m.user_id
        where not exists (
          select 1 from app.appointments a
          where a.patient_id = p.id and a.status in ('scheduled', 'arrived') and a.ends_at > now())
        order by pp.approved_at asc nulls last
        limit 500`)
      return res.rows.map((r) => ({
        patient: {
          id: r.id,
          fileNo: r.file_no,
          firstName: r.first_name,
          lastName: r.last_name,
          phoneE164: r.phone_e164,
        },
        plans: r.plans,
        items: r.items,
        amount: Number(r.amount),
        approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
        doctorId: r.doctor_id,
        doctorName: r.doctor_name,
        lastVisit: r.last_visit ? new Date(r.last_visit).toISOString() : null,
      }))
    })
  }

  listItems(actor: ClinicScopedActor, input: ListPlanItemsInput) {
    const date = input.status === "done" ? treatmentPlanItems.doneAt : treatmentPlanItems.createdAt
    return this.db.tx(actor, (tx) =>
      tx
        .select({
          ...itemViewColumns,
          createdAt: treatmentPlanItems.createdAt,
          plan: {
            name: treatmentPlans.name,
            status: treatmentPlans.status,
            version: treatmentPlans.version,
          },
          doctorId: treatmentPlans.doctorId,
          doctorName: users.fullName,
          patient: {
            id: patients.id,
            fileNo: patients.fileNo,
            firstName: patients.firstName,
            lastName: patients.lastName,
          },
        })
        .from(treatmentPlanItems)
        .innerJoin(
          treatmentPlans,
          and(
            eq(treatmentPlans.clinicId, treatmentPlanItems.clinicId),
            eq(treatmentPlans.id, treatmentPlanItems.planId),
          ),
        )
        .innerJoin(
          patients,
          and(
            eq(patients.clinicId, treatmentPlans.clinicId),
            eq(patients.id, treatmentPlans.patientId),
          ),
        )
        .leftJoin(
          memberships,
          and(
            eq(memberships.clinicId, treatmentPlans.clinicId),
            eq(memberships.id, treatmentPlans.doctorId),
          ),
        )
        .leftJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          doneMember,
          and(
            eq(doneMember.clinicId, treatmentPlanItems.clinicId),
            eq(doneMember.id, treatmentPlanItems.doneBy),
          ),
        )
        .leftJoin(doneUser, eq(doneUser.id, doneMember.userId))
        .where(
          and(
            isNull(patients.deletedAt),
            input.patientId ? eq(treatmentPlans.patientId, input.patientId) : undefined,
            input.status ? eq(treatmentPlanItems.status, input.status) : undefined,
            input.planStatus ? eq(treatmentPlans.status, input.planStatus) : undefined,
            input.doctorId ? eq(treatmentPlans.doctorId, input.doctorId) : undefined,
            input.from ? gte(date, new Date(input.from)) : undefined,
            input.to ? lt(date, new Date(input.to)) : undefined,
          ),
        )
        .orderBy(desc(date), asc(treatmentPlanItems.tooth))
        .limit(input.limit),
    )
  }

  addItems(actor: ClinicScopedActor, planId: string, input: AddPlanItemsInput) {
    return this.db.tx(actor, async (tx) => {
      const plan = await this.plan(tx, planId, true)
      if (plan.status === "rejected") throw conflict("PLAN_LOCKED")
      return this.insertItems(tx, actor, plan, input)
    })
  }

  /**
   * A service performed now, without an offer (veterinary "Hizmetler",
   * K-045). It goes to the patient's services record: one approved plan per
   * patient, created on first use, with no responsible doctor so the
   * commission follows who performed each line.
   */
  addService(actor: ClinicScopedActor, patientId: string, input: AddServiceInput) {
    return this.db.tx(actor, (tx) => this.addServiceIn(tx, actor, patientId, input))
  }

  /** `addService` inside the caller's transaction (vaccinations charge this way, K-046). */
  async addServiceIn(tx: Tx, actor: ClinicScopedActor, patientId: string, input: AddServiceInput) {
    await this.assertPatient(tx, patientId, notFound)
    if (input.doctorId) await this.assertDoctor(tx, input.doctorId)
    await tx
      .insert(treatmentPlans)
      .values({
        clinicId: actor.clinicId,
        patientId,
        name: "Hizmetler",
        kind: "services",
        status: "approved",
        approvedAt: new Date(),
        createdBy: actor.userId,
      })
      .onConflictDoNothing()
    const [plan] = await tx
      .select()
      .from(treatmentPlans)
      .where(and(eq(treatmentPlans.patientId, patientId), eq(treatmentPlans.kind, "services")))
    const [item] = await this.insertItems(
      tx,
      actor,
      plan!,
      { catalogId: input.catalogId, name: input.name, price: input.price, notes: input.notes },
      input.doctorId ?? actor.membershipId,
    )
    return item!
  }

  /** Adds lines to a plan; `doneBy` saves them as performed by that member. */
  private async insertItems(
    tx: Tx,
    actor: ClinicScopedActor,
    plan: typeof treatmentPlans.$inferSelect,
    input: AddPlanItemsInput,
    doneBy?: string,
  ) {
    const planId = plan.id
    const done = !!input.done || !!doneBy
    {
      let name = input.name
      let effect: TreatmentEffect | null = null
      let price = input.price
      let scope: TreatmentScope
      if (input.catalogId) {
        const [c] = await tx
          .select()
          .from(treatmentCatalog)
          .where(and(eq(treatmentCatalog.id, input.catalogId), eq(treatmentCatalog.isActive, true)))
        if (!c) throw badRequest("INVALID_CATALOG_ITEM")
        name = c.name
        price ??= c.price ?? 0
        scope = c.scope
        effect = c.effect
      } else {
        scope = input.teeth?.length ? "tooth" : input.jaw ? "jaw" : "mouth"
      }

      const teeth = input.teeth ?? []
      const surfaces = input.surfaces ?? []
      const needsTeeth = scope === "tooth" || scope === "surface"
      if (
        // No mouth chart outside dentistry (K-044).
        (actor.vertical === "vet" && (teeth.length || input.jaw || surfaces.length)) ||
        (needsTeeth && !teeth.length) ||
        (scope === "surface" && !surfaces.length) ||
        (scope === "jaw" && !input.jaw)
      )
        throw badRequest("INVALID_LOCATION")

      const base = {
        clinicId: actor.clinicId,
        planId,
        catalogId: input.catalogId ?? null,
        name: name!,
        price: price ?? 0,
        effect,
        notes: input.notes || null,
        ...(done
          ? { status: "done" as const, doneAt: new Date(), doneBy: doneBy ?? actor.membershipId }
          : {}),
      }
      const rows = needsTeeth
        ? teeth.map((tooth) => ({
            ...base,
            tooth,
            surfaces: input.catalogId && scope === "tooth" ? [] : surfaces,
          }))
        : [{ ...base, jaw: scope === "jaw" ? input.jaw! : null }]
      // "Done today" skips the separate approval step: the draft plan is approved.
      if (done && plan.status === "draft") await this.approve(tx, planId)
      const items = await tx.insert(treatmentPlanItems).values(rows).returning(itemColumns)
      if (done) {
        for (const item of items) await this.applyEffect(tx, actor, plan.patientId, item)
        await this.inventory.consume(tx, actor, items)
      }
      await this.audit.record(tx, actor, {
        action: "treatment_plan.items_add",
        entityType: "treatment_plan",
        entityId: planId,
        patientId: plan.patientId,
        meta: { count: items.length, done },
      })
      return items
    }
  }

  updateItem(actor: ClinicScopedActor, id: string, input: UpdatePlanItemInput) {
    return this.db.tx(actor, (tx) => this.updateItemIn(tx, actor, id, input))
  }

  /** `updateItem` inside the caller's transaction. */
  async updateItemIn(tx: Tx, actor: ClinicScopedActor, id: string, input: UpdatePlanItemInput) {
    const [item] = await tx
      .select({
        status: treatmentPlanItems.status,
        planId: treatmentPlanItems.planId,
        price: treatmentPlanItems.price,
        discount: treatmentPlanItems.discount,
        appliedFindingId: treatmentPlanItems.appliedFindingId,
      })
      .from(treatmentPlanItems)
      .where(eq(treatmentPlanItems.id, id))
    if (!item) throw notFound()
    const plan = await this.plan(tx, item.planId)
    if (plan.status === "rejected") throw conflict("PLAN_LOCKED")
    if (input.status === "done" && plan.status !== "approved") throw conflict("PLAN_NOT_APPROVED")
    // A performed treatment's price is what the patient owes (K-024); change it only while planned.
    if (
      (input.price !== undefined || input.discount !== undefined) &&
      (input.status ?? item.status) !== "planned"
    )
      throw conflict("ITEM_NOT_PLANNED")
    // A lower price caps the discount; an explicit discount must fit the price.
    const price = input.price ?? item.price
    if (input.discount !== undefined && input.discount > price)
      throw badRequest("DISCOUNT_TOO_HIGH")
    const discount =
      input.discount ?? (input.price !== undefined ? Math.min(item.discount, price) : undefined)

    const statusChanged = input.status !== undefined && input.status !== item.status
    const done = input.status === "done"
    const [updated] = await tx
      .update(treatmentPlanItems)
      .set({
        status: input.status,
        price: input.price,
        discount,
        surfaces: input.surfaces,
        notes: input.notes === undefined ? undefined : input.notes || null,
        doneAt: statusChanged ? (done ? new Date() : null) : undefined,
        doneBy: statusChanged ? (done ? actor.membershipId : null) : undefined,
      })
      .where(eq(treatmentPlanItems.id, id))
      .returning(itemColumns)
    if (statusChanged && done) {
      await this.applyEffect(tx, actor, plan.patientId, updated!)
      await this.inventory.consume(tx, actor, [updated!])
    } else if (statusChanged && item.status === "done") {
      // Undo removes the finding the treatment added; findings it cleared stay cleared.
      if (item.appliedFindingId)
        await tx.delete(toothFindings).where(eq(toothFindings.id, item.appliedFindingId))
      await this.inventory.release(tx, [id])
    }
    await this.audit.record(tx, actor, {
      action: "treatment_plan.item_update",
      entityType: "treatment_plan_item",
      entityId: id,
      patientId: plan.patientId,
      meta: { fields: Object.keys(input), status: input.status ?? null },
    })
    return updated!
  }

  /**
   * Spreads a plan discount over its planned lines in proportion to their
   * price (K-024). Replaces their earlier discounts; done lines keep theirs.
   */
  discountPlan(actor: ClinicScopedActor, id: string, input: PlanDiscountInput) {
    return this.db.tx(actor, async (tx) => {
      const plan = await this.plan(tx, id, true)
      if (plan.status === "rejected") throw conflict("PLAN_LOCKED")
      const items = await tx
        .select({ id: treatmentPlanItems.id, price: treatmentPlanItems.price })
        .from(treatmentPlanItems)
        .where(and(eq(treatmentPlanItems.planId, id), eq(treatmentPlanItems.status, "planned")))
        .orderBy(desc(treatmentPlanItems.price), asc(treatmentPlanItems.id))
      const total = items.reduce((s, i) => s + i.price, 0)
      if (!items.length || !total) throw conflict("NOTHING_TO_DISCOUNT")
      const wanted =
        input.type === "percent" ? Math.round((total * input.value) / 100) : input.value
      if (wanted > total) throw badRequest("DISCOUNT_TOO_HIGH")
      // Largest remainder: shares add up exactly to the wanted amount.
      const shares = items.map((i) => Math.floor((wanted * i.price) / total))
      let rest = wanted - shares.reduce((s, x) => s + x, 0)
      for (let k = 0; rest > 0; k = (k + 1) % items.length)
        if (shares[k]! < items[k]!.price) {
          shares[k]!++
          rest--
        }
      for (const [k, item] of items.entries())
        await tx
          .update(treatmentPlanItems)
          .set({ discount: shares[k]! })
          .where(eq(treatmentPlanItems.id, item.id))
      await this.audit.record(tx, actor, {
        action: "treatment_plan.discount",
        entityType: "treatment_plan",
        entityId: id,
        patientId: plan.patientId,
        meta: { type: input.type, count: items.length },
      })
      return this.planView(tx, id)
    })
  }

  removeItem(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [item] = await tx
        .select({ planId: treatmentPlanItems.planId })
        .from(treatmentPlanItems)
        .where(eq(treatmentPlanItems.id, id))
      if (!item) throw notFound()
      const plan = await this.plan(tx, item.planId)
      // Approved lines are cancelled instead, so the agreed plan stays traceable.
      if (plan.status !== "draft") throw conflict("PLAN_LOCKED")
      await tx.delete(treatmentPlanItems).where(eq(treatmentPlanItems.id, id))
      await this.audit.record(tx, actor, {
        action: "treatment_plan.item_delete",
        entityType: "treatment_plan_item",
        entityId: id,
        patientId: plan.patientId,
      })
    })
  }

  // --- helpers --------------------------------------------------------------

  private async plansView(tx: Tx, where: SQL) {
    const plans = await tx
      .select({
        id: treatmentPlans.id,
        patientId: treatmentPlans.patientId,
        name: treatmentPlans.name,
        status: treatmentPlans.status,
        doctorId: treatmentPlans.doctorId,
        doctorName: users.fullName,
        notes: treatmentPlans.notes,
        approvedAt: treatmentPlans.approvedAt,
        version: treatmentPlans.version,
        createdAt: treatmentPlans.createdAt,
      })
      .from(treatmentPlans)
      .leftJoin(
        memberships,
        and(
          eq(memberships.clinicId, treatmentPlans.clinicId),
          eq(memberships.id, treatmentPlans.doctorId),
        ),
      )
      .leftJoin(users, eq(users.id, memberships.userId))
      .where(where)
      .orderBy(asc(treatmentPlans.createdAt))
    if (!plans.length) return []
    const items = await this.itemsWithDoneBy(tx)
      .where(
        inArray(
          treatmentPlanItems.planId,
          plans.map((p) => p.id),
        ),
      )
      .orderBy(asc(treatmentPlanItems.createdAt), asc(treatmentPlanItems.tooth))
    return plans.map((p) => ({ ...p, items: items.filter((i) => i.planId === p.id) }))
  }

  private itemsWithDoneBy(tx: Tx) {
    return tx
      .select(itemViewColumns)
      .from(treatmentPlanItems)
      .leftJoin(
        doneMember,
        and(
          eq(doneMember.clinicId, treatmentPlanItems.clinicId),
          eq(doneMember.id, treatmentPlanItems.doneBy),
        ),
      )
      .leftJoin(doneUser, eq(doneUser.id, doneMember.userId))
  }

  private async approve(tx: Tx, planId: string) {
    await tx
      .update(treatmentPlans)
      .set({
        status: "approved",
        approvedAt: new Date(),
        version: sql`${treatmentPlans.version} + 1`,
      })
      .where(eq(treatmentPlans.id, planId))
  }

  /**
   * Updates the chart when a treatment is done: a filling clears caries on
   * its surfaces, an extraction leaves a missing tooth, and so on. The added
   * finding is remembered on the item so an undo can remove it.
   */
  private async applyEffect(
    tx: Tx,
    actor: ClinicScopedActor,
    patientId: string,
    item: EffectTarget,
  ) {
    const { tooth, effect } = item
    if (!tooth || !effect) return
    const onTooth = and(eq(toothFindings.patientId, patientId), eq(toothFindings.tooth, tooth))
    let surfaces: ToothSurface[] = []

    if (effect === "filling") {
      surfaces = item.surfaces as ToothSurface[]
      const treated = new Set(surfaces)
      const decays = await tx
        .select({ id: toothFindings.id, surfaces: toothFindings.surfaces })
        .from(toothFindings)
        .where(and(onTooth, inArray(toothFindings.kind, ["caries", "fracture"])))
      for (const d of decays) {
        const left = treated.size ? d.surfaces.filter((s) => !treated.has(s as ToothSurface)) : []
        if (!left.length || !d.surfaces.length)
          await tx.delete(toothFindings).where(eq(toothFindings.id, d.id))
        else if (left.length !== d.surfaces.length)
          await tx.update(toothFindings).set({ surfaces: left }).where(eq(toothFindings.id, d.id))
      }
      // Already filled there (e.g. a redo): nothing new to show on the chart.
      const fillings = await tx
        .select({ surfaces: toothFindings.surfaces })
        .from(toothFindings)
        .where(and(onTooth, eq(toothFindings.kind, "filling")))
      if (
        fillings.some(
          (f) =>
            surfaces.every((x) => f.surfaces.includes(x)) &&
            (surfaces.length || !f.surfaces.length),
        )
      )
        return
    } else if (effect === "missing") {
      await tx.delete(toothFindings).where(onTooth)
    } else {
      if (effect === "implant")
        await tx.delete(toothFindings).where(and(onTooth, eq(toothFindings.kind, "missing")))
      const [same] = await tx
        .select({ id: toothFindings.id })
        .from(toothFindings)
        .where(and(onTooth, eq(toothFindings.kind, effect)))
      if (same) return
    }

    const [f] = await tx
      .insert(toothFindings)
      .values({
        clinicId: actor.clinicId,
        patientId,
        tooth,
        surfaces,
        kind: effect,
        createdBy: actor.userId,
      })
      .returning({ id: toothFindings.id })
    await tx
      .update(treatmentPlanItems)
      .set({ appliedFindingId: f!.id })
      .where(eq(treatmentPlanItems.id, item.id))
  }

  private async planView(tx: Tx, id: string) {
    const [p] = await this.plansView(tx, eq(treatmentPlans.id, id))
    return p!
  }

  /** `asPlan`: plan endpoints may not change the services record (K-045). */
  private async plan(tx: Tx, id: string, asPlan = false) {
    const [p] = await tx.select().from(treatmentPlans).where(eq(treatmentPlans.id, id))
    if (!p) throw notFound()
    if (asPlan && p.kind === "services") throw conflict("PLAN_LOCKED")
    return p
  }

  private async hasDone(tx: Tx, planId: string) {
    const [d] = await tx
      .select({ id: treatmentPlanItems.id })
      .from(treatmentPlanItems)
      .where(and(eq(treatmentPlanItems.planId, planId), eq(treatmentPlanItems.status, "done")))
      .limit(1)
    return !!d
  }

  private async assertPatient(tx: Tx, patientId: string, error: () => Error) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)))
    if (!p) throw error()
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
}
