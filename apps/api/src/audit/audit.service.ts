import { Injectable } from "@nestjs/common"
import { auditLog } from "@clinic/db"
import type { Actor } from "../common/actor.js"
import type { Tx } from "../db/db.service.js"

export type AuditEntry = {
  action: string
  clinicId?: string | null
  entityType?: string
  entityId?: string
  patientId?: string
  /** Field names and non-sensitive values only. Never names, notes, phone numbers. */
  meta?: Record<string, unknown>
}

/** Writes in the caller's transaction: the audit row commits or rolls back with the change. */
@Injectable()
export class AuditService {
  async record(tx: Tx, actor: Actor, entry: AuditEntry): Promise<void> {
    const actorId =
      actor.type === "user" ? actor.userId : actor.type === "platform" ? actor.adminId : null
    const clinicId =
      entry.clinicId !== undefined
        ? entry.clinicId
        : actor.type === "platform"
          ? null
          : (actor.clinicId ?? null)
    await tx.insert(auditLog).values({
      clinicId,
      actorType: actor.type,
      actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      patientId: entry.patientId,
      ip: actor.ip,
      meta: entry.meta ?? {},
    })
  }
}
