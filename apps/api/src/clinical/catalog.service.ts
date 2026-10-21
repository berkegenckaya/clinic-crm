import { Injectable } from "@nestjs/common"
import { asc, eq, sql } from "drizzle-orm"
import {
  defaultCatalogFor,
  type CatalogItemInput,
  type ClinicVertical,
  type ListCatalogInput,
  type UpdateCatalogItemInput,
} from "@clinic/contracts"
import { treatmentCatalog } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { conflict, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"

const columns = {
  id: treatmentCatalog.id,
  category: treatmentCatalog.category,
  name: treatmentCatalog.name,
  scope: treatmentCatalog.scope,
  price: treatmentCatalog.price,
  currency: treatmentCatalog.currency,
  isActive: treatmentCatalog.isActive,
  sortOrder: treatmentCatalog.sortOrder,
  effect: treatmentCatalog.effect,
}

/** The clinic's treatment price list (K-020). */
@Injectable()
export class CatalogService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  /** Copies the default list into a clinic; runs inside signup's transaction. */
  static async seed(tx: Tx, clinicId: string, vertical: ClinicVertical) {
    await tx
      .insert(treatmentCatalog)
      .values(
        defaultCatalogFor(vertical).map((c, i) => ({ clinicId, ...c, sortOrder: (i + 1) * 10 })),
      )
  }

  list(actor: ClinicScopedActor, input: ListCatalogInput) {
    return this.db.tx(actor, (tx) =>
      tx
        .select(columns)
        .from(treatmentCatalog)
        .where(input.includeInactive ? undefined : eq(treatmentCatalog.isActive, true))
        .orderBy(asc(treatmentCatalog.sortOrder), asc(treatmentCatalog.name)),
    )
  }

  create(actor: ClinicScopedActor, input: CatalogItemInput) {
    return this.db.tx(actor, async (tx) => {
      const sortOrder =
        input.sortOrder ??
        (await tx
          .select({ max: sql<number>`coalesce(max(${treatmentCatalog.sortOrder}), 0)::int` })
          .from(treatmentCatalog)
          .then(([r]) => r!.max + 10))
      const [c] = await tx
        .insert(treatmentCatalog)
        .values({ clinicId: actor.clinicId, ...input, price: input.price ?? null, sortOrder })
        .returning(columns)
      await this.audit.record(tx, actor, {
        action: "catalog.create",
        entityType: "treatment_catalog",
        entityId: c!.id,
      })
      return c!
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateCatalogItemInput) {
    return this.db.tx(actor, async (tx) => {
      const [c] = await tx
        .update(treatmentCatalog)
        .set(input)
        .where(eq(treatmentCatalog.id, id))
        .returning(columns)
      if (!c) throw notFound()
      await this.audit.record(tx, actor, {
        action: "catalog.update",
        entityType: "treatment_catalog",
        entityId: id,
        meta: { fields: Object.keys(input) },
      })
      return c
    })
  }

  /** Entries used in a plan cannot be deleted, only deactivated. */
  async remove(actor: ClinicScopedActor, id: string) {
    try {
      await this.db.tx(actor, async (tx) => {
        const [c] = await tx
          .delete(treatmentCatalog)
          .where(eq(treatmentCatalog.id, id))
          .returning({ id: treatmentCatalog.id })
        if (!c) throw notFound()
        await this.audit.record(tx, actor, {
          action: "catalog.delete",
          entityType: "treatment_catalog",
          entityId: id,
        })
      })
    } catch (e) {
      if (isForeignKeyViolation(e, "treatment_plan_items_catalog_fk"))
        throw conflict("CATALOG_ITEM_IN_USE")
      throw e
    }
  }

  /** For clinics created before the catalogue existed, or that emptied it. */
  loadDefaults(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const [any] = await tx.select({ id: treatmentCatalog.id }).from(treatmentCatalog).limit(1)
      if (any) throw conflict("CATALOG_NOT_EMPTY")
      await CatalogService.seed(tx, actor.clinicId, actor.vertical ?? "dental")
      await this.audit.record(tx, actor, { action: "catalog.load_defaults" })
      return tx
        .select(columns)
        .from(treatmentCatalog)
        .orderBy(asc(treatmentCatalog.sortOrder), asc(treatmentCatalog.name))
    })
  }
}
