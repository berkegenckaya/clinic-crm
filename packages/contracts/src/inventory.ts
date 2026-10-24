import { z } from "zod"

// --- inventory (K-031) ------------------------------------------------------
export const INVENTORY_CATEGORIES = [
  "consumable",
  "restorative",
  "endodontic",
  "implant",
  "prosthetic",
  "medicine",
  "hygiene",
  "equipment",
  "vaccine",
  "other",
] as const
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number]
export const INVENTORY_MOVEMENT_KINDS = ["in", "out", "count", "use"] as const
export type InventoryMovementKind = (typeof INVENTORY_MOVEMENT_KINDS)[number]

const uuid = z.uuid()
/** Up to two decimals (ml, gr). */
const quantity = z
  .number()
  .min(0)
  .max(1_000_000)
  .refine((n) => Math.round(n * 100) === n * 100, "En çok iki ondalık")
const cost = z.number().int().min(0).max(100_000_000_000)
const text = (max: number) => z.string().trim().max(max)

export const inventoryItemSchema = z.object({
  name: text(200).min(1),
  category: z.enum(INVENTORY_CATEGORIES).default("consumable"),
  unit: text(20).min(1).default("adet"),
  minStock: quantity.default(0),
  unitCost: cost.optional(),
  supplier: text(200).optional(),
  code: text(100).optional(),
  notes: text(1000).optional(),
  /** Veterinary: the application type the product is given as (K-050). */
  vaccineTypeId: uuid.nullable().optional(),
})
export const updateInventoryItemSchema = z.object({
  name: text(200).min(1).optional(),
  category: z.enum(INVENTORY_CATEGORIES).optional(),
  unit: text(20).min(1).optional(),
  minStock: quantity.optional(),
  unitCost: cost.nullable().optional(),
  supplier: text(200).nullable().optional(),
  code: text(100).nullable().optional(),
  notes: text(1000).nullable().optional(),
  vaccineTypeId: uuid.nullable().optional(),
  isActive: z.boolean().optional(),
})

/**
 * A stock movement entered by hand. `in`/`out` move `quantity`; `count`
 * sets the branch's stock to `quantity` (a stock take).
 */
export const inventoryMovementSchema = z
  .object({
    itemId: uuid,
    kind: z.enum(["in", "out", "count"]),
    quantity,
    /** Defaults to the clinic's first active branch. */
    branchId: uuid.optional(),
    /** Kuruş per unit, purchases only; also updates the item's cost. */
    unitCost: cost.optional(),
    /** Purchases only: also record the total as a supplies expense (finance.write). */
    recordExpense: z.boolean().optional(),
    /** Purchases only: batch and expiry date (K-050). */
    lotNo: text(60).optional(),
    expiresOn: z.iso.date().optional(),
    note: text(500).optional(),
  })
  .refine((v) => v.kind === "count" || v.quantity > 0, {
    message: "Miktar girin",
    path: ["quantity"],
  })
  .refine((v) => v.kind === "in" || (!v.lotNo && !v.expiresOn), {
    message: "Lot ve SKT yalnız girişte",
    path: ["lotNo"],
  })

export const listInventoryMovementsSchema = z.object({
  itemId: uuid.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(300),
})

/** Replaces the materials a catalogue treatment uses. */
export const treatmentMaterialsSchema = z.object({
  materials: z
    .array(z.object({ itemId: uuid, quantity: quantity.refine((n) => n > 0, "Miktar girin") }))
    .max(30)
    .refine((m) => new Set(m.map((x) => x.itemId)).size === m.length, "Malzeme tekrar ediyor"),
})

export type InventoryItemInput = z.infer<typeof inventoryItemSchema>
export type UpdateInventoryItemInput = z.infer<typeof updateInventoryItemSchema>
export type InventoryMovementInput = z.infer<typeof inventoryMovementSchema>
export type ListInventoryMovementsInput = z.infer<typeof listInventoryMovementsSchema>
export type TreatmentMaterialsInput = z.infer<typeof treatmentMaterialsSchema>

export type InventoryItem = {
  id: string
  name: string
  category: InventoryCategory
  unit: string
  minStock: number
  /** Null when not set or hidden from the role (doctors see no money, K-024). */
  unitCost: number | null
  supplier: string | null
  code: string | null
  notes: string | null
  vaccineTypeId: string | null
  /** Lot and expiry of the latest purchase that had one (K-050). */
  lastLot: { lotNo: string | null; expiresOn: string | null } | null
  isActive: boolean
  /** Total over all branches. */
  stock: number
  byBranch: { branchId: string; branchName: string; stock: number }[]
  low: boolean
  lastMovementAt: string | null
  /** Catalogue treatments that use it. */
  usedBy: number
}

export type InventoryMovement = {
  id: string
  itemId: string
  itemName: string
  unit: string
  branchId: string
  branchName: string
  kind: InventoryMovementKind
  quantity: number
  unitCost: number | null
  planItemId: string | null
  /** The treatment that used it, for "use" rows. */
  treatmentName: string | null
  expenseId: string | null
  lotNo: string | null
  expiresOn: string | null
  /** The application that used it ("use" rows, K-050). */
  vaccinationId: string | null
  note: string | null
  memberName: string | null
  createdAt: string
}

export type AssistantStock = {
  total: number
  lowCount: number
  items: { id: string; name: string; unit: string; stock: number; minStock: number; low: boolean }[]
}

export type TreatmentMaterialLink = {
  catalogId: string
  itemId: string
  itemName: string
  unit: string
  quantity: number
}
