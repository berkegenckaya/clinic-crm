import { Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, sql } from "drizzle-orm"
import {
  hasPermission,
  type InventoryItem,
  type InventoryItemInput,
  type InventoryMovement,
  type InventoryMovementInput,
  type ListInventoryMovementsInput,
  type TreatmentMaterialLink,
  type TreatmentMaterialsInput,
  type UpdateInventoryItemInput,
} from "@clinic/contracts"
import {
  branches,
  inventoryItems,
  inventoryMovements,
  treatmentCatalog,
  treatmentMaterials,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, forbidden, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { FinanceService, today } from "../finance/finance.service.js"

const num = (v: unknown) => Number(v ?? 0)
/** Two-decimal quantities without float noise. */
const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Materials and their stock (K-031). Stock is the sum of a ledger of
 * movements per branch; a performed treatment uses the materials linked to
 * its catalogue entry, and undoing it gives them back.
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly finance: FinanceService,
  ) {}

  // --- items ------------------------------------------------------------------

  list(actor: ClinicScopedActor, includeInactive = false): Promise<InventoryItem[]> {
    return this.db.tx(actor, (tx) => this.items(tx, actor, undefined, includeInactive))
  }

  create(actor: ClinicScopedActor, input: InventoryItemInput) {
    return this.db.tx(actor, async (tx) => {
      const [row] = await tx
        .insert(inventoryItems)
        .values({
          clinicId: actor.clinicId,
          name: input.name,
          category: input.category,
          unit: input.unit,
          minStock: input.minStock,
          unitCost: this.seesMoney(actor) ? (input.unitCost ?? null) : null,
          supplier: input.supplier || null,
          code: input.code || null,
          notes: input.notes || null,
          vaccineTypeId: input.vaccineTypeId ?? null,
        })
        .returning({ id: inventoryItems.id })
        .catch(invalidVaccineType)
      await this.audit.record(tx, actor, {
        action: "inventory.item_create",
        entityType: "inventory_item",
        entityId: row!.id,
      })
      return (await this.items(tx, actor, row!.id, true))[0]!
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateInventoryItemInput) {
    return this.db.tx(actor, async (tx) => {
      await this.assertItem(tx, id)
      const blank = (v: string | null | undefined) => (v === undefined ? undefined : v || null)
      await tx
        .update(inventoryItems)
        .set({
          name: input.name,
          category: input.category,
          unit: input.unit,
          minStock: input.minStock,
          unitCost: this.seesMoney(actor) ? input.unitCost : undefined,
          supplier: blank(input.supplier),
          code: blank(input.code),
          notes: blank(input.notes),
          vaccineTypeId: input.vaccineTypeId,
          isActive: input.isActive,
        })
        .where(eq(inventoryItems.id, id))
        .catch(invalidVaccineType)
      await this.audit.record(tx, actor, {
        action: "inventory.item_update",
        entityType: "inventory_item",
        entityId: id,
        meta: { fields: Object.keys(input) },
      })
      return (await this.items(tx, actor, id, true))[0]!
    })
  }

  // --- movements --------------------------------------------------------------

  /** A purchase, waste or stock take; returns the item with its new stock. */
  move(actor: ClinicScopedActor, input: InventoryMovementInput) {
    return this.db.tx(actor, async (tx) => {
      const item = await this.assertItem(tx, input.itemId)
      const branchId = input.branchId ?? (await this.defaultBranch(tx))
      if (input.branchId) {
        const [b] = await tx
          .select({ id: branches.id })
          .from(branches)
          .where(eq(branches.id, input.branchId))
        if (!b) throw badRequest("INVALID_BRANCH")
      }
      let quantity =
        input.kind === "in" ? input.quantity : input.kind === "out" ? -input.quantity : 0
      if (input.kind === "count") {
        const [s] = await tx
          .select({ stock: sql<string>`coalesce(sum(${inventoryMovements.quantity}), 0)` })
          .from(inventoryMovements)
          .where(
            and(
              eq(inventoryMovements.itemId, input.itemId),
              eq(inventoryMovements.branchId, branchId),
            ),
          )
        quantity = round2(input.quantity - num(s!.stock))
      }

      const purchase = input.kind === "in"
      const unitCost = purchase && this.seesMoney(actor) ? input.unitCost : undefined
      let expenseId: string | null = null
      if (purchase && input.recordExpense) {
        if (!hasPermission(actor.role, "finance.write")) throw forbidden()
        if (!unitCost) throw badRequest("UNIT_COST_REQUIRED")
        const e = await this.finance.insertExpense(tx, actor, {
          category: "supplies",
          description: `${item.name} × ${input.quantity} ${item.unit}`.slice(0, 300),
          amount: Math.max(1, Math.round(unitCost * input.quantity)),
          method: "transfer",
          spentOn: today(await this.timeZone(tx, actor)),
          branchId,
        })
        expenseId = e.id
      }

      if (quantity !== 0) {
        const [m] = await tx
          .insert(inventoryMovements)
          .values({
            clinicId: actor.clinicId,
            itemId: input.itemId,
            branchId,
            kind: input.kind,
            quantity,
            unitCost: unitCost ?? null,
            expenseId,
            lotNo: input.lotNo || null,
            expiresOn: input.expiresOn ?? null,
            note: input.note || null,
            memberId: actor.membershipId,
            createdBy: actor.userId,
          })
          .returning({ id: inventoryMovements.id })
        await this.audit.record(tx, actor, {
          action: "inventory.movement",
          entityType: "inventory_item",
          entityId: input.itemId,
          meta: { kind: input.kind, movementId: m!.id, expense: !!expenseId },
        })
      }
      if (unitCost !== undefined)
        await tx.update(inventoryItems).set({ unitCost }).where(eq(inventoryItems.id, input.itemId))
      return (await this.items(tx, actor, input.itemId, true))[0]!
    })
  }

  movements(
    actor: ClinicScopedActor,
    input: ListInventoryMovementsInput,
  ): Promise<InventoryMovement[]> {
    return this.db.tx(actor, async (tx) => {
      const where = [sql`true`]
      if (input.itemId) where.push(sql`m.item_id = ${input.itemId}`)
      if (input.from) where.push(sql`m.created_at >= ${new Date(input.from)}`)
      if (input.to) where.push(sql`m.created_at < ${new Date(input.to)}`)
      const r = await tx.execute<Record<string, unknown>>(sql`
        select m.id, m.item_id, i.name as item_name, i.unit, m.branch_id, b.name as branch_name,
               m.kind, m.quantity, m.unit_cost, m.plan_item_id,
               coalesce(pi.name, v.name) as treatment_name, m.expense_id, m.lot_no,
               m.expires_on::text as expires_on, m.vaccination_id, m.note,
               u.full_name as member_name, m.created_at
        from app.inventory_movements m
        join app.inventory_items i on i.id = m.item_id
        join app.branches b on b.id = m.branch_id
        left join app.memberships ms on ms.id = m.member_id
        left join app.users u on u.id = ms.user_id
        left join app.treatment_plan_items pi on pi.id = m.plan_item_id
        left join app.vaccinations v on v.id = m.vaccination_id
        where ${sql.join(where, sql` and `)}
        order by m.created_at desc
        limit ${input.limit}`)
      const money = this.seesMoney(actor)
      return r.rows.map((m) => ({
        id: m.id as string,
        itemId: m.item_id as string,
        itemName: m.item_name as string,
        unit: m.unit as string,
        branchId: m.branch_id as string,
        branchName: m.branch_name as string,
        kind: m.kind as InventoryMovement["kind"],
        quantity: num(m.quantity),
        unitCost: money && m.unit_cost !== null ? num(m.unit_cost) : null,
        planItemId: (m.plan_item_id as string | null) ?? null,
        treatmentName: (m.treatment_name as string | null) ?? null,
        expenseId: (m.expense_id as string | null) ?? null,
        lotNo: (m.lot_no as string | null) ?? null,
        expiresOn: (m.expires_on as string | null) ?? null,
        vaccinationId: (m.vaccination_id as string | null) ?? null,
        note: (m.note as string | null) ?? null,
        memberName: (m.member_name as string | null) ?? null,
        createdAt: new Date(m.created_at as string).toISOString(),
      }))
    })
  }

  // --- treatment materials ----------------------------------------------------

  materials(actor: ClinicScopedActor): Promise<TreatmentMaterialLink[]> {
    return this.db.tx(actor, async (tx) =>
      (
        await tx
          .select({
            catalogId: treatmentMaterials.catalogId,
            itemId: treatmentMaterials.itemId,
            itemName: inventoryItems.name,
            unit: inventoryItems.unit,
            quantity: treatmentMaterials.quantity,
          })
          .from(treatmentMaterials)
          .innerJoin(inventoryItems, eq(inventoryItems.id, treatmentMaterials.itemId))
          .orderBy(asc(inventoryItems.name))
      ).map((m) => ({ ...m, quantity: num(m.quantity) })),
    )
  }

  setMaterials(actor: ClinicScopedActor, catalogId: string, input: TreatmentMaterialsInput) {
    return this.db.tx(actor, async (tx) => {
      const [c] = await tx
        .select({ id: treatmentCatalog.id })
        .from(treatmentCatalog)
        .where(eq(treatmentCatalog.id, catalogId))
      if (!c) throw notFound()
      const ids = input.materials.map((m) => m.itemId)
      if (ids.length) {
        const found = await tx
          .select({ id: inventoryItems.id })
          .from(inventoryItems)
          .where(inArray(inventoryItems.id, ids))
        if (found.length !== ids.length) throw badRequest("INVALID_INVENTORY_ITEM")
      }
      await tx.delete(treatmentMaterials).where(eq(treatmentMaterials.catalogId, catalogId))
      if (ids.length)
        await tx.insert(treatmentMaterials).values(
          input.materials.map((m) => ({
            clinicId: actor.clinicId,
            catalogId,
            itemId: m.itemId,
            quantity: m.quantity,
          })),
        )
      await this.audit.record(tx, actor, {
        action: "inventory.materials_set",
        entityType: "treatment_catalog",
        entityId: catalogId,
        meta: { count: ids.length },
      })
      return input.materials
    })
  }

  // --- used by the clinical module (same transaction) -------------------------

  /** Takes the linked materials out of stock for treatments just performed. */
  async consume(
    tx: Tx,
    actor: ClinicScopedActor,
    items: { id: string; catalogId: string | null }[],
  ) {
    const catalogIds = [...new Set(items.flatMap((i) => (i.catalogId ? [i.catalogId] : [])))]
    if (!catalogIds.length) return
    const links = await tx
      .select({
        catalogId: treatmentMaterials.catalogId,
        itemId: treatmentMaterials.itemId,
        quantity: treatmentMaterials.quantity,
      })
      .from(treatmentMaterials)
      .innerJoin(inventoryItems, eq(inventoryItems.id, treatmentMaterials.itemId))
      .where(
        and(inArray(treatmentMaterials.catalogId, catalogIds), eq(inventoryItems.isActive, true)),
      )
    if (!links.length) return
    const branchId = await this.defaultBranch(tx)
    const rows = items.flatMap((i) =>
      links
        .filter((l) => l.catalogId === i.catalogId)
        .map((l) => ({
          clinicId: actor.clinicId,
          itemId: l.itemId,
          branchId,
          kind: "use" as const,
          quantity: -num(l.quantity),
          planItemId: i.id,
          memberId: actor.membershipId,
          createdBy: actor.userId,
        })),
    )
    if (rows.length) await tx.insert(inventoryMovements).values(rows)
  }

  /** A performed treatment was undone: its materials go back. */
  async release(tx: Tx, planItemIds: string[]) {
    if (!planItemIds.length) return
    await tx
      .delete(inventoryMovements)
      .where(
        and(
          inArray(inventoryMovements.planItemId, planItemIds),
          eq(inventoryMovements.kind, "use"),
        ),
      )
  }

  /**
   * A vaccination / application given with a stock product (K-050). Deleting
   * the vaccination removes the row (FK cascade), so the stock comes back.
   */
  async useForVaccination(
    tx: Tx,
    actor: ClinicScopedActor,
    input: { itemId: string; quantity: number; vaccinationId: string },
  ) {
    await tx.insert(inventoryMovements).values({
      clinicId: actor.clinicId,
      itemId: input.itemId,
      branchId: await this.defaultBranch(tx),
      kind: "use",
      quantity: -input.quantity,
      vaccinationId: input.vaccinationId,
      memberId: actor.membershipId,
      createdBy: actor.userId,
    })
  }

  /** The product given as an application, with its latest lot (K-050). */
  async itemIn(tx: Tx, actor: ClinicScopedActor, id: string) {
    const [item] = await this.items(tx, actor, id, true)
    return item
  }

  /** Active items at or under their minimum (notifications, assistant). */
  async lowIn(tx: Tx, actor: ClinicScopedActor) {
    return (await this.items(tx, actor)).filter((i) => i.low)
  }

  // --- helpers ----------------------------------------------------------------

  private seesMoney(actor: ClinicScopedActor) {
    return hasPermission(actor.role, "finance.read")
  }

  private async assertItem(tx: Tx, id: string) {
    const [i] = await tx
      .select({ id: inventoryItems.id, name: inventoryItems.name, unit: inventoryItems.unit })
      .from(inventoryItems)
      .where(eq(inventoryItems.id, id))
    if (!i) throw notFound()
    return i
  }

  /** Where stock goes when no branch is given: the first active branch. */
  private async defaultBranch(tx: Tx) {
    const [b] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.isActive, true))
      .orderBy(asc(branches.createdAt))
      .limit(1)
    if (!b) throw badRequest("INVALID_BRANCH")
    return b.id
  }

  private async timeZone(tx: Tx, actor: ClinicScopedActor) {
    const r = await tx.execute<{ timezone: string }>(
      sql`select timezone from app.clinics where id = ${actor.clinicId}`,
    )
    return r.rows[0]!.timezone
  }

  private async items(
    tx: Tx,
    actor: ClinicScopedActor,
    id?: string,
    includeInactive = false,
  ): Promise<InventoryItem[]> {
    const filter = id ? sql`i.id = ${id}` : includeInactive ? sql`true` : sql`i.is_active`
    const rows = await tx.execute<Record<string, unknown>>(sql`
      select i.*, coalesce(s.stock, 0) as stock, s.last_at,
             (select count(*)::int from app.treatment_materials tm where tm.item_id = i.id) as used_by,
             lot.lot_no as last_lot_no, lot.expires_on::text as last_expires_on
      from app.inventory_items i
      left join (select item_id, sum(quantity) as stock, max(created_at) as last_at
                 from app.inventory_movements group by item_id) s on s.item_id = i.id
      left join lateral (select lm.lot_no, lm.expires_on from app.inventory_movements lm
                 where lm.item_id = i.id and lm.kind = 'in'
                   and (lm.lot_no is not null or lm.expires_on is not null)
                 order by lm.created_at desc limit 1) lot on true
      where ${filter}
      order by i.name`)
    const ids = rows.rows.map((r) => r.id as string)
    const per = ids.length
      ? await tx.execute<{ item_id: string; branch_id: string; name: string; stock: string }>(sql`
          select m.item_id, m.branch_id, b.name, sum(m.quantity) as stock
          from app.inventory_movements m join app.branches b on b.id = m.branch_id
          where m.item_id in (${sql.join(
            ids.map((x) => sql`${x}`),
            sql`, `,
          )})
          group by m.item_id, m.branch_id, b.name order by b.name`)
      : { rows: [] }
    const money = this.seesMoney(actor)
    return rows.rows.map((r) => {
      const stock = round2(num(r.stock))
      const minStock = num(r.min_stock)
      return {
        id: r.id as string,
        name: r.name as string,
        category: r.category as InventoryItem["category"],
        unit: r.unit as string,
        minStock,
        unitCost: money && r.unit_cost !== null ? num(r.unit_cost) : null,
        supplier: (r.supplier as string | null) ?? null,
        code: (r.code as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        vaccineTypeId: (r.vaccine_type_id as string | null) ?? null,
        lastLot:
          r.last_lot_no || r.last_expires_on
            ? {
                lotNo: (r.last_lot_no as string | null) ?? null,
                expiresOn: (r.last_expires_on as string | null) ?? null,
              }
            : null,
        isActive: r.is_active as boolean,
        stock,
        byBranch: per.rows
          .filter((p) => p.item_id === r.id)
          .map((p) => ({ branchId: p.branch_id, branchName: p.name, stock: round2(num(p.stock)) })),
        low: (r.is_active as boolean) && minStock > 0 && stock <= minStock,
        lastMovementAt: r.last_at ? new Date(r.last_at as string).toISOString() : null,
        usedBy: num(r.used_by),
      }
    })
  }
}

const invalidVaccineType = (e: unknown) => {
  if (isForeignKeyViolation(e, "inventory_items_vaccine_type_fk"))
    throw badRequest("INVALID_VACCINE_TYPE")
  throw e
}
