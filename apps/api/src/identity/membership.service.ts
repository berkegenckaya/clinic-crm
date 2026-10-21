import { Injectable } from "@nestjs/common"
import { and, eq } from "drizzle-orm"
import { type ClinicRole, type ClinicVertical } from "@clinic/contracts"
import { clinics, memberships } from "@clinic/db"
import { userContext } from "../common/actor.js"
import { TtlCache } from "../common/ttl-cache.js"
import { DbService } from "../db/db.service.js"

export type MembershipContext = {
  membershipId: string
  role: ClinicRole
  branchIds: string[]
  clinicStatus: string
  clinicVertical: ClinicVertical
  /** Doctor in a clinic whose setting limits doctors to their own patients (K-037). */
  ownPatientsOnly: boolean
}

const CACHE_TTL_MS = 30_000

/**
 * Current role and clinic status for a (user, clinic). The role is always read
 * from the database, never trusted from the token, so a role change or a
 * deactivation takes effect within CACHE_TTL_MS.
 */
@Injectable()
export class MembershipService {
  private readonly cache = new TtlCache<MembershipContext | null>(CACHE_TTL_MS)

  constructor(private readonly db: DbService) {}

  resolve(userId: string, clinicId: string): Promise<MembershipContext | null> {
    return this.cache.getOrLoad(`${userId}:${clinicId}`, () => this.load(userId, clinicId))
  }

  private load(userId: string, clinicId: string): Promise<MembershipContext | null> {
    return this.db.tx(userContext(userId, clinicId), async (tx) => {
      const [row] = await tx
        .select({
          membershipId: memberships.id,
          role: memberships.role,
          branchIds: memberships.branchIds,
          isActive: memberships.isActive,
          clinicStatus: clinics.status,
          clinicVertical: clinics.vertical,
          settings: clinics.settings,
        })
        .from(memberships)
        .innerJoin(clinics, eq(clinics.id, memberships.clinicId))
        .where(and(eq(memberships.userId, userId), eq(memberships.clinicId, clinicId)))
      if (!row?.isActive) return null
      return {
        membershipId: row.membershipId,
        role: row.role,
        branchIds: row.branchIds,
        clinicStatus: row.clinicStatus,
        clinicVertical: row.clinicVertical,
        ownPatientsOnly: row.role === "doctor" && row.settings.doctorPatientScope === "own",
      }
    })
  }

  /** Call after changing a membership so this instance does not serve stale data. */
  invalidate(userId: string, clinicId: string): void {
    this.cache.delete(`${userId}:${clinicId}`)
  }

  /** Clinic-wide change (suspension): drop every cached membership of the clinic. */
  invalidateClinic(clinicId: string): void {
    this.cache.deleteWhere((key) => key.endsWith(`:${clinicId}`))
  }
}
