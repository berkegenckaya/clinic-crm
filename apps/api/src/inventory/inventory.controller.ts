import { Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  inventoryItemSchema,
  inventoryMovementSchema,
  listInventoryMovementsSchema,
  treatmentMaterialsSchema,
  updateInventoryItemSchema,
  type InventoryItemInput,
  type InventoryMovementInput,
  type ListInventoryMovementsInput,
  type TreatmentMaterialsInput,
  type UpdateInventoryItemInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { InventoryService } from "./inventory.service.js"

const uuid = new ParseUUIDPipe()

/** Stok (K-031): everyone treating or at the desk reads it; assistants and managers move it. */
@ApiTags("inventory")
@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @RequirePermission("inventory.read")
  @Get("inventory/items")
  list(@CurrentActor() actor: ClinicScopedActor, @Query("all") all?: string) {
    return this.inventory.list(actor, all === "true")
  }

  @RequirePermission("inventory.write")
  @Post("inventory/items")
  create(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(inventoryItemSchema) body: InventoryItemInput,
  ) {
    return this.inventory.create(actor, body)
  }

  @RequirePermission("inventory.write")
  @Patch("inventory/items/:id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateInventoryItemSchema) body: UpdateInventoryItemInput,
  ) {
    return this.inventory.update(actor, id, body)
  }

  @RequirePermission("inventory.read")
  @Get("inventory/movements")
  movements(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listInventoryMovementsSchema) query: ListInventoryMovementsInput,
  ) {
    return this.inventory.movements(actor, query)
  }

  @RequirePermission("inventory.write")
  @Post("inventory/movements")
  move(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(inventoryMovementSchema) body: InventoryMovementInput,
  ) {
    return this.inventory.move(actor, body)
  }

  @RequirePermission("inventory.read")
  @Get("inventory/materials")
  materials(@CurrentActor() actor: ClinicScopedActor) {
    return this.inventory.materials(actor)
  }

  @RequirePermission("inventory.write")
  @Put("treatment-catalog/:id/materials")
  setMaterials(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(treatmentMaterialsSchema) body: TreatmentMaterialsInput,
  ) {
    return this.inventory.setMaterials(actor, id, body)
  }
}
