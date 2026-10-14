import { Injectable } from "@nestjs/common"
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm"
import { clinics, supportAccessGrants } from "@clinic/db"
import type { PlatformActor } from "../common/actor.js"
import { forbidden, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService } from "../db/db.service.js"
import { MembershipService } from "../identity/membership.service.js"

/** Platform operations on clinics. Never returns patient data. */
@Injectable()
export class PlatformService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly memberships: MembershipService,
  ) {}

  listClinics(actor: PlatformActor) {
    return this.db.tx(actor, (tx) =>
      tx
        .select({
          id: clinics.id,
          name: clinics.name,
          slug: clinics.slug,
          status: clinics.status,
          trialEndsAt: clinics.trialEndsAt,
          suspendedAt: clinics.suspendedAt,
          createdAt: clinics.createdAt,
          // Qualified explicitly: drizzle renders ${clinics.id} as a bare "id", which
          // inside the subquery would resolve to m.id. Platform may read memberships
          // (metadata only) under RLS.
          memberCount: sql<number>`(select count(*)::int from app.memberships m
                                    where m.clinic_id = "clinics"."id" and m.is_active)`,
        })
        .from(clinics)
        .orderBy(desc(clinics.createdAt))
        .limit(500),
    )
  }

  /** Runs in the clinic's context so the audit row (clinic_id set) passes RLS. */
  async setSuspended(actor: PlatformActor, clinicId: string, suspended: boolean, reason?: string) {
    const result = await this.db.tx(
      actor,
      async (tx) => {
        const [c] = await tx
          .update(clinics)
          .set(
            suspended
              ? { status: "suspended", suspendedAt: new Date(), suspendedReason: reason }
              : {
                  // Back to trial if the trial has not ended yet.
                  status: sql`case when ${clinics.trialEndsAt} > now() then 'trial' else 'active' end`,
                  suspendedAt: null,
                  suspendedReason: null,
                },
          )
          .where(eq(clinics.id, clinicId))
          .returning({ id: clinics.id, status: clinics.status })
        if (!c) throw notFound()
        // clinic_id set so the clinic sees this in its own audit log.
        await this.audit.record(tx, actor, {
          action: suspended ? "platform.clinic_suspend" : "platform.clinic_unsuspend",
          clinicId,
          entityType: "clinic",
          entityId: clinicId,
          meta: reason ? { reason } : {},
        })
        return c
      },
      clinicId,
    )
    this.memberships.invalidateClinic(clinicId)
    return result
  }

  /** Grants this admin can currently use (clinic owners create them). */
  activeGrants(actor: PlatformActor) {
    return this.db.tx(actor, (tx) =>
      tx
        .select({
          id: supportAccessGrants.id,
          clinicId: supportAccessGrants.clinicId,
          clinicName: clinics.name,
          scope: supportAccessGrants.scope,
          reason: supportAccessGrants.reason,
          expiresAt: supportAccessGrants.expiresAt,
        })
        .from(supportAccessGrants)
        .innerJoin(clinics, eq(clinics.id, supportAccessGrants.clinicId))
        .where(
          and(
            isNull(supportAccessGrants.revokedAt),
            gt(supportAccessGrants.expiresAt, new Date()),
            or(
              isNull(supportAccessGrants.platformAdminId),
              eq(supportAccessGrants.platformAdminId, actor.adminId),
            ),
          ),
        ),
    )
  }

  /** API-side check before support access; RLS enforces the same rule again. */
  async assertGrant(actor: PlatformActor, clinicId: string): Promise<void> {
    const grants = await this.activeGrants(actor)
    if (!grants.some((g) => g.clinicId === clinicId)) throw forbidden("NO_SUPPORT_GRANT")
  }
}
