import { Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm"
import {
  addCalendarDays,
  splitShares,
  type PackageTemplate,
  type PackageTemplateInput,
  type PatientPackage,
  type SellPackageInput,
} from "@clinic/contracts"
import {
  packageTemplateItems,
  packageTemplates,
  patientPackageItems,
  patientPackages,
  patients,
  treatmentCatalog,
  treatmentPlanItems,
  vaccinations,
  vaccineTypes,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { AuditService } from "../audit/audit.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { today } from "../finance/finance.service.js"

const invalidTemplate = (e: unknown) => {
  if (isForeignKeyViolation(e, "package_templates_catalog_fk"))
    throw badRequest("INVALID_CATALOG_ITEM")
  if (isForeignKeyViolation(e, "package_template_items_type_fk"))
    throw badRequest("INVALID_VACCINE_TYPE")
  throw e
}

/**
 * Vaccine packages (K-050). A template lists the applications and their day
 * offsets; selling it to an animal charges one service line and opens one
 * item per application. A shot of the same type fills the first open item
 * instead of being charged; cancelling keeps the given items' shares.
 */
@Injectable()
export class PackagesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly clinical: ClinicalService,
  ) {}

  // --- templates ----------------------------------------------------------------

  templates(actor: ClinicScopedActor, includeInactive = false): Promise<PackageTemplate[]> {
    return this.db.tx(actor, (tx) =>
      this.templateRows(tx, includeInactive ? undefined : eq(packageTemplates.isActive, true)),
    )
  }

  createTemplate(actor: ClinicScopedActor, input: PackageTemplateInput) {
    return this.db.tx(actor, async (tx) => {
      const [last] = await tx
        .select({ max: sql<number>`coalesce(max(${packageTemplates.sortOrder}), 0)::int` })
        .from(packageTemplates)
      const [t] = await tx
        .insert(packageTemplates)
        .values({
          clinicId: actor.clinicId,
          name: input.name,
          species: input.species,
          catalogId: input.catalogId,
          isActive: input.isActive,
          sortOrder: last!.max + 10,
        })
        .returning({ id: packageTemplates.id })
        .catch(invalidTemplate)
      await this.setItems(tx, actor, t!.id, input.items)
      await this.audit.record(tx, actor, {
        action: "package_template.create",
        entityType: "package_template",
        entityId: t!.id,
      })
      return (await this.templateRows(tx, eq(packageTemplates.id, t!.id)))[0]!
    })
  }

  /** Replaces the template; packages already sold keep their own items. */
  updateTemplate(actor: ClinicScopedActor, id: string, input: PackageTemplateInput) {
    return this.db.tx(actor, async (tx) => {
      const [t] = await tx
        .update(packageTemplates)
        .set({
          name: input.name,
          species: input.species,
          catalogId: input.catalogId,
          isActive: input.isActive,
        })
        .where(eq(packageTemplates.id, id))
        .returning({ id: packageTemplates.id })
        .catch(invalidTemplate)
      if (!t) throw notFound()
      await tx.delete(packageTemplateItems).where(eq(packageTemplateItems.templateId, id))
      await this.setItems(tx, actor, id, input.items)
      await this.audit.record(tx, actor, {
        action: "package_template.update",
        entityType: "package_template",
        entityId: id,
      })
      return (await this.templateRows(tx, eq(packageTemplates.id, id)))[0]!
    })
  }

  removeTemplate(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [t] = await tx
        .delete(packageTemplates)
        .where(eq(packageTemplates.id, id))
        .returning({ id: packageTemplates.id })
      if (!t) throw notFound()
      await this.audit.record(tx, actor, {
        action: "package_template.delete",
        entityType: "package_template",
        entityId: id,
      })
    })
  }

  // --- sold packages ------------------------------------------------------------

  list(actor: ClinicScopedActor, patientId: string): Promise<PatientPackage[]> {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      return this.rows(tx, eq(patientPackages.patientId, patientId))
    })
  }

  /** Charges the package's service once and opens its items from `startedOn`. */
  sell(actor: ClinicScopedActor, patientId: string, input: SellPackageInput) {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      const [template] = await tx
        .select()
        .from(packageTemplates)
        .where(and(eq(packageTemplates.id, input.templateId), eq(packageTemplates.isActive, true)))
      if (!template) throw badRequest("INVALID_PACKAGE_TEMPLATE")
      const items = await tx
        .select({
          vaccineTypeId: packageTemplateItems.vaccineTypeId,
          name: vaccineTypes.name,
          offsetDays: packageTemplateItems.offsetDays,
          share: packageTemplateItems.share,
        })
        .from(packageTemplateItems)
        .innerJoin(vaccineTypes, eq(vaccineTypes.id, packageTemplateItems.vaccineTypeId))
        .where(eq(packageTemplateItems.templateId, template.id))
        .orderBy(asc(packageTemplateItems.position))
      const startedOn = input.startedOn ?? today(await this.timeZone(tx, actor))

      const line = await this.clinical.addServiceIn(tx, actor, patientId, {
        catalogId: template.catalogId,
        doctorId: input.doctorId,
      })
      const [p] = await tx
        .insert(patientPackages)
        .values({
          clinicId: actor.clinicId,
          patientId,
          templateId: template.id,
          name: template.name,
          price: line.price,
          startedOn,
          planItemId: line.id,
          createdBy: actor.userId,
        })
        .returning({ id: patientPackages.id })
      // The template's shares are weights: the parts always add up to the price paid.
      const shares = splitShares(
        line.price,
        items.map((i) => i.share),
      )
      await tx.insert(patientPackageItems).values(
        items.map((i, n) => ({
          clinicId: actor.clinicId,
          packageId: p!.id,
          patientId,
          vaccineTypeId: i.vaccineTypeId,
          name: i.name,
          position: n + 1,
          dueOn: addCalendarDays(startedOn, i.offsetDays),
          share: shares[n]!,
        })),
      )
      await this.audit.record(tx, actor, {
        action: "package.sell",
        entityType: "patient_package",
        entityId: p!.id,
        patientId,
        meta: { items: items.length },
      })
      return (await this.rows(tx, eq(patientPackages.id, p!.id)))[0]!
    })
  }

  /**
   * The owner gives up the package: the service line is replaced by the
   * given items' shares (none: cancelled) and the open items stop reminding.
   * Any overpayment shows as credit on the account.
   */
  cancel(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx.select().from(patientPackages).where(eq(patientPackages.id, id))
      if (!p) throw notFound()
      if (p.status !== "active") throw conflict("PACKAGE_NOT_ACTIVE")
      const [{ kept } = { kept: 0 }] = await tx
        .select({ kept: sql<number>`coalesce(sum(${patientPackageItems.share}), 0)::bigint` })
        .from(patientPackageItems)
        .where(
          and(
            eq(patientPackageItems.packageId, id),
            sql`${patientPackageItems.vaccinationId} is not null`,
          ),
        )
      const keptAmount = Number(kept)

      let planItemId = p.planItemId
      if (planItemId) {
        const [line] = await tx
          .select({ status: treatmentPlanItems.status })
          .from(treatmentPlanItems)
          .where(eq(treatmentPlanItems.id, planItemId))
        if (line?.status === "done") {
          await this.clinical.updateItemIn(tx, actor, planItemId, { status: "cancelled" })
          planItemId = null
          if (keptAmount > 0) {
            const kept = await this.clinical.addServiceIn(tx, actor, p.patientId, {
              name: `${p.name} (iptal, yapılan kısım)`.slice(0, 200),
              price: keptAmount,
            })
            planItemId = kept.id
          }
        }
      }
      await tx
        .update(patientPackages)
        .set({ status: "cancelled", cancelledAt: new Date(), planItemId })
        .where(eq(patientPackages.id, id))
      await this.audit.record(tx, actor, {
        action: "package.cancel",
        entityType: "patient_package",
        entityId: id,
        patientId: p.patientId,
        meta: { kept: keptAmount },
      })
      return (await this.rows(tx, eq(patientPackages.id, id)))[0]!
    })
  }

  // --- used by vaccinations (same transaction) ----------------------------------

  /** The first open item of a type in the animal's active packages, oldest package first. */
  async openItem(tx: Tx, patientId: string, vaccineTypeId: string) {
    const [item] = await tx
      .select({ id: patientPackageItems.id, packageId: patientPackageItems.packageId })
      .from(patientPackageItems)
      .innerJoin(patientPackages, eq(patientPackages.id, patientPackageItems.packageId))
      .where(
        and(
          eq(patientPackageItems.patientId, patientId),
          eq(patientPackageItems.vaccineTypeId, vaccineTypeId),
          isNull(patientPackageItems.vaccinationId),
          eq(patientPackages.status, "active"),
        ),
      )
      .orderBy(
        asc(patientPackages.startedOn),
        asc(patientPackages.id),
        asc(patientPackageItems.position),
      )
      .limit(1)
    return item ?? null
  }

  async fill(tx: Tx, item: { id: string; packageId: string }, vaccinationId: string) {
    await tx
      .update(patientPackageItems)
      .set({ vaccinationId })
      .where(eq(patientPackageItems.id, item.id))
    await this.refresh(tx, [item.packageId])
  }

  /** Packages a vaccination filled, read before deleting it (the FK then reopens the item). */
  async filledBy(tx: Tx, vaccinationId: string) {
    const rows = await tx
      .select({ packageId: patientPackageItems.packageId })
      .from(patientPackageItems)
      .where(eq(patientPackageItems.vaccinationId, vaccinationId))
    return rows.map((r) => r.packageId)
  }

  /** Active ⇄ completed as items are filled or reopened; cancelled stays. */
  async refresh(tx: Tx, packageIds: string[]) {
    if (!packageIds.length) return
    await tx
      .update(patientPackages)
      .set({
        status: sql`case when exists (select 1 from app.patient_package_items i
          where i.package_id = ${patientPackages.id} and i.vaccination_id is null)
          then 'active' else 'completed' end`,
      })
      .where(
        and(inArray(patientPackages.id, packageIds), sql`${patientPackages.status} <> 'cancelled'`),
      )
  }

  // --- helpers ------------------------------------------------------------------

  private async setItems(
    tx: Tx,
    actor: ClinicScopedActor,
    templateId: string,
    items: PackageTemplateInput["items"],
  ) {
    await tx
      .insert(packageTemplateItems)
      .values(
        items.map((i, n) => ({
          clinicId: actor.clinicId,
          templateId,
          vaccineTypeId: i.vaccineTypeId,
          position: n + 1,
          offsetDays: i.offsetDays,
          share: i.share,
        })),
      )
      .catch(invalidTemplate)
  }

  private async templateRows(tx: Tx, where?: SQL): Promise<PackageTemplate[]> {
    const rows = await tx
      .select({
        id: packageTemplates.id,
        name: packageTemplates.name,
        species: packageTemplates.species,
        catalogId: packageTemplates.catalogId,
        catalogName: treatmentCatalog.name,
        price: treatmentCatalog.price,
        isActive: packageTemplates.isActive,
      })
      .from(packageTemplates)
      .innerJoin(
        treatmentCatalog,
        and(
          eq(treatmentCatalog.clinicId, packageTemplates.clinicId),
          eq(treatmentCatalog.id, packageTemplates.catalogId),
        ),
      )
      .where(where)
      .orderBy(asc(packageTemplates.sortOrder), asc(packageTemplates.name))
    const items = rows.length
      ? await tx
          .select({
            templateId: packageTemplateItems.templateId,
            vaccineTypeId: packageTemplateItems.vaccineTypeId,
            name: vaccineTypes.name,
            offsetDays: packageTemplateItems.offsetDays,
            share: packageTemplateItems.share,
          })
          .from(packageTemplateItems)
          .innerJoin(vaccineTypes, eq(vaccineTypes.id, packageTemplateItems.vaccineTypeId))
          .where(
            inArray(
              packageTemplateItems.templateId,
              rows.map((r) => r.id),
            ),
          )
          .orderBy(asc(packageTemplateItems.position))
      : []
    return rows.map((r) => ({
      ...r,
      items: items.filter((i) => i.templateId === r.id).map(({ templateId: _, ...i }) => i),
    }))
  }

  private async rows(tx: Tx, where: SQL): Promise<PatientPackage[]> {
    const packages = await tx
      .select()
      .from(patientPackages)
      .where(where)
      .orderBy(sql`${patientPackages.status} = 'cancelled'`, asc(patientPackages.startedOn))
    if (!packages.length) return []
    const items = await tx
      .select({
        id: patientPackageItems.id,
        packageId: patientPackageItems.packageId,
        vaccineTypeId: patientPackageItems.vaccineTypeId,
        name: patientPackageItems.name,
        position: patientPackageItems.position,
        dueOn: patientPackageItems.dueOn,
        share: patientPackageItems.share,
        vaccinationId: patientPackageItems.vaccinationId,
        givenOn: vaccinations.givenOn,
      })
      .from(patientPackageItems)
      .leftJoin(vaccinations, eq(vaccinations.id, patientPackageItems.vaccinationId))
      .where(
        inArray(
          patientPackageItems.packageId,
          packages.map((p) => p.id),
        ),
      )
      .orderBy(asc(patientPackageItems.position))
    return packages.map((p) => {
      const own = items.filter((i) => i.packageId === p.id).map(({ packageId: _, ...i }) => i)
      return {
        id: p.id,
        patientId: p.patientId,
        name: p.name,
        price: p.price,
        startedOn: p.startedOn,
        status: p.status,
        planItemId: p.planItemId,
        cancelledAt: p.cancelledAt?.toISOString() ?? null,
        kept:
          p.status === "cancelled"
            ? own.reduce((sum, i) => sum + (i.vaccinationId ? i.share : 0), 0)
            : p.price,
        items: own,
      }
    })
  }

  private async patient(tx: Tx, id: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }

  private async timeZone(tx: Tx, actor: ClinicScopedActor) {
    const r = await tx.execute<{ timezone: string }>(
      sql`select timezone from app.clinics where id = ${actor.clinicId}`,
    )
    return r.rows[0]!.timezone
  }
}
