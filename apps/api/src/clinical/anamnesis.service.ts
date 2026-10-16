import { Injectable } from "@nestjs/common"
import { and, desc, eq, inArray, isNull } from "drizzle-orm"
import type { AnamnesisData } from "@clinic/contracts"
import { patientAnamnesis, patients, users } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"

const columns = {
  id: patientAnamnesis.id,
  data: patientAnamnesis.data,
  recordedByName: users.fullName,
  createdAt: patientAnamnesis.createdAt,
}

/**
 * Medical history (K-021). Append-only: every save is a new version, the
 * latest is current. Audit entries never carry the content (KVKK).
 */
@Injectable()
export class AnamnesisService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  /** Current version (`null` when none has been recorded yet). */
  current(actor: ClinicScopedActor, patientId: string) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      const [row] = await this.versions(tx, patientId).limit(1)
      await this.audit.record(tx, actor, {
        action: "anamnesis.view",
        entityType: "patient",
        entityId: patientId,
        patientId,
      })
      return { current: row ?? null }
    })
  }

  /** Current version of each patient that has one, for the day's briefing (K-028). */
  currentMany(actor: ClinicScopedActor, patientIds: string[]) {
    return this.db.tx(actor, async (tx) => {
      if (!patientIds.length) return new Map<string, AnamnesisData>()
      const rows = await tx
        .selectDistinctOn([patientAnamnesis.patientId], {
          patientId: patientAnamnesis.patientId,
          data: patientAnamnesis.data,
        })
        .from(patientAnamnesis)
        .where(inArray(patientAnamnesis.patientId, patientIds))
        .orderBy(patientAnamnesis.patientId, desc(patientAnamnesis.id))
      for (const r of rows)
        await this.audit.record(tx, actor, {
          action: "anamnesis.view",
          entityType: "patient",
          entityId: r.patientId,
          patientId: r.patientId,
        })
      return new Map(rows.map((r) => [r.patientId, r.data as AnamnesisData]))
    })
  }

  history(actor: ClinicScopedActor, patientId: string) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      return this.versions(tx, patientId).limit(100)
    })
  }

  record(actor: ClinicScopedActor, patientId: string, data: AnamnesisData) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      const [row] = await tx
        .insert(patientAnamnesis)
        .values({ clinicId: actor.clinicId, patientId, data, recordedBy: actor.userId })
        .returning({ id: patientAnamnesis.id })
      await this.audit.record(tx, actor, {
        action: "anamnesis.record",
        entityType: "patient_anamnesis",
        entityId: row!.id,
        patientId,
      })
      const [created] = await this.versions(tx, patientId, row!.id)
      return created!
    })
  }

  private versions(tx: Tx, patientId: string, id?: string) {
    return tx
      .select(columns)
      .from(patientAnamnesis)
      .leftJoin(users, eq(users.id, patientAnamnesis.recordedBy))
      .where(
        and(
          eq(patientAnamnesis.patientId, patientId),
          id ? eq(patientAnamnesis.id, id) : undefined,
        ),
      )
      .orderBy(desc(patientAnamnesis.id))
  }

  private async assertPatient(tx: Tx, patientId: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }
}
