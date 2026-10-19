import { Inject, Injectable } from "@nestjs/common"
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm"
import type { z } from "zod"
import type {
  acceptInvitationSchema,
  branchSchema,
  inviteSchema,
  supportGrantSchema,
  unitSchema,
  updateClinicSchema,
  updateMemberSchema,
} from "@clinic/contracts"
import {
  auditLog,
  branches,
  clinics,
  invitations,
  memberships,
  supportAccessGrants,
  units,
  users,
} from "@clinic/db"
import { anonymous, type ClinicScopedActor } from "../common/actor.js"
import { randomToken, sha256 } from "../common/crypto.js"
import { badRequest, conflict, forbidden, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { normalizePhone } from "../common/phone.js"
import { ENV, type Env } from "../config/env.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, setClinicContext, type Tx } from "../db/db.service.js"
import { invitationMail } from "../identity/mail-templates.js"
import { MailService } from "../identity/mail.service.js"
import { MembershipService } from "../identity/membership.service.js"
import { PasswordService } from "../identity/password.service.js"

const INVITATION_TTL_MS = 7 * 86_400_000

type In<S extends z.ZodType> = z.infer<S>

@Injectable()
export class TenancyService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly memberships: MembershipService,
    private readonly passwords: PasswordService,
    private readonly mail: MailService,
  ) {}

  // --- clinic -----------------------------------------------------------------

  getClinic(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const [c] = await tx.select().from(clinics).where(eq(clinics.id, actor.clinicId))
      return c
    })
  }

  updateClinic(actor: ClinicScopedActor, input: In<typeof updateClinicSchema>) {
    return this.db.tx(actor, async (tx) => {
      const [current] = await tx.select().from(clinics).where(eq(clinics.id, actor.clinicId))
      const [c] = await tx
        .update(clinics)
        .set({
          name: input.name,
          timezone: input.timezone,
          settings: input.settings ? { ...current!.settings, ...input.settings } : undefined,
        })
        .where(eq(clinics.id, actor.clinicId))
        .returning()
      await this.audit.record(tx, actor, {
        action: "clinic.update",
        entityType: "clinic",
        entityId: actor.clinicId,
        meta: { fields: Object.keys(input), settings: input.settings ?? null },
      })
      // The doctor patient scope is part of the cached membership context.
      if (input.settings) this.memberships.invalidateClinic(actor.clinicId)
      return c
    })
  }

  // --- branches & units -------------------------------------------------------

  listBranches(actor: ClinicScopedActor) {
    return this.db.tx(actor, (tx) => tx.select().from(branches).orderBy(branches.createdAt))
  }

  createBranch(actor: ClinicScopedActor, input: In<typeof branchSchema>) {
    return this.db.tx(actor, async (tx) => {
      const [b] = await tx
        .insert(branches)
        .values({
          clinicId: actor.clinicId,
          name: input.name,
          phoneE164: input.phone ? normalizePhone(input.phone) : null,
          address: input.address,
          workingHours: input.workingHours ?? {},
          isActive: input.isActive ?? true,
        })
        .returning()
      await this.audit.record(tx, actor, {
        action: "branch.create",
        entityType: "branch",
        entityId: b!.id,
      })
      return b
    })
  }

  updateBranch(actor: ClinicScopedActor, id: string, input: Partial<In<typeof branchSchema>>) {
    return this.db.tx(actor, async (tx) => {
      const [b] = await tx
        .update(branches)
        .set({
          name: input.name,
          phoneE164: input.phone === undefined ? undefined : normalizePhone(input.phone),
          address: input.address,
          workingHours: input.workingHours,
          isActive: input.isActive,
        })
        .where(eq(branches.id, id))
        .returning()
      if (!b) throw notFound()
      await this.audit.record(tx, actor, {
        action: "branch.update",
        entityType: "branch",
        entityId: id,
        meta: { fields: Object.keys(input) },
      })
      return b
    })
  }

  listUnits(actor: ClinicScopedActor) {
    return this.db.tx(actor, (tx) => tx.select().from(units).orderBy(units.createdAt))
  }

  createUnit(actor: ClinicScopedActor, input: In<typeof unitSchema>) {
    return this.db.tx(actor, async (tx) => {
      // The composite FK (clinic_id, branch_id) rejects another clinic's branch.
      const [u] = await tx
        .insert(units)
        .values({ clinicId: actor.clinicId, branchId: input.branchId, name: input.name })
        .returning()
        .catch((e: unknown) => {
          if (isForeignKeyViolation(e, "units_branch_fk")) throw badRequest("INVALID_BRANCH")
          throw e
        })
      await this.audit.record(tx, actor, {
        action: "unit.create",
        entityType: "unit",
        entityId: u!.id,
      })
      return u
    })
  }

  updateUnit(actor: ClinicScopedActor, id: string, input: Partial<In<typeof unitSchema>>) {
    return this.db.tx(actor, async (tx) => {
      const [u] = await tx
        .update(units)
        .set({ name: input.name, isActive: input.isActive, branchId: input.branchId })
        .where(eq(units.id, id))
        .returning()
      if (!u) throw notFound()
      await this.audit.record(tx, actor, {
        action: "unit.update",
        entityType: "unit",
        entityId: id,
      })
      return u
    })
  }

  // --- members ------------------------------------------------------------------

  listMembers(actor: ClinicScopedActor) {
    return this.db.tx(actor, (tx) =>
      tx
        .select({
          id: memberships.id,
          userId: memberships.userId,
          fullName: users.fullName,
          email: users.email,
          role: memberships.role,
          branchIds: memberships.branchIds,
          isActive: memberships.isActive,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.clinicId, actor.clinicId))
        .orderBy(users.fullName),
    )
  }

  updateMember(actor: ClinicScopedActor, id: string, input: In<typeof updateMemberSchema>) {
    // Only an owner can create or remove owners; an admin cannot escalate.
    if (actor.role !== "owner" && input.role === "owner") throw forbidden("OWNER_ONLY")
    return this.db.tx(actor, async (tx) => {
      const [target] = await tx.select().from(memberships).where(eq(memberships.id, id))
      if (!target) throw notFound()
      if (actor.role !== "owner" && target.role === "owner") throw forbidden("OWNER_ONLY")

      const losesOwner =
        target.role === "owner" &&
        ((input.role !== undefined && input.role !== "owner") || input.isActive === false)
      if (losesOwner) await this.assertAnotherOwner(tx, target.id)

      const [m] = await tx
        .update(memberships)
        .set({ role: input.role, branchIds: input.branchIds, isActive: input.isActive })
        .where(eq(memberships.id, id))
        .returning()
      await this.audit.record(tx, actor, {
        action: "member.update",
        entityType: "membership",
        entityId: id,
        meta: { from: { role: target.role, isActive: target.isActive }, to: input },
      })
      this.memberships.invalidate(target.userId, actor.clinicId)
      return m
    })
  }

  private async assertAnotherOwner(tx: Tx, exceptMembershipId: string): Promise<void> {
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(memberships)
      .where(
        and(
          eq(memberships.role, "owner"),
          eq(memberships.isActive, true),
          sql`${memberships.id} <> ${exceptMembershipId}`,
        ),
      )
    if ((row?.n ?? 0) === 0) throw conflict("LAST_OWNER")
  }

  // --- invitations ------------------------------------------------------------

  async invite(actor: ClinicScopedActor, input: In<typeof inviteSchema>) {
    if (actor.role !== "owner" && input.role === "owner") throw forbidden("OWNER_ONLY")
    const token = randomToken()
    const invitation = await this.db.tx(actor, async (tx) => {
      const [inv] = await tx
        .insert(invitations)
        .values({
          clinicId: actor.clinicId,
          email: input.email,
          role: input.role,
          branchIds: input.branchIds,
          tokenHash: sha256(token),
          invitedBy: actor.userId,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        })
        .returning({
          id: invitations.id,
          email: invitations.email,
          expiresAt: invitations.expiresAt,
        })
      await this.audit.record(tx, actor, {
        action: "invitation.create",
        entityType: "invitation",
        entityId: inv!.id,
        meta: { role: input.role },
      })
      const [clinic] = await tx
        .select({ name: clinics.name })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId))
      return { ...inv!, clinicName: clinic?.name ?? "Klinik" }
    })
    const { clinicName, ...result } = invitation
    await this.mail.send(
      invitationMail(input.email, `${this.env.APP_ORIGIN}/invite?token=${token}`, clinicName),
    )
    return result
  }

  /**
   * Public: joins the clinic. A new e-mail creates the user; an existing user
   * must prove the account with its password.
   */
  async acceptInvitation(input: In<typeof acceptInvitationSchema>, ip: string | null) {
    const tokenHash = sha256(input.token)
    const actor = anonymous(ip)
    return this.db.tx(actor, async (tx) => {
      const res = await tx.execute<{
        id: string
        clinic_id: string
        email: string
        role: string
        branch_ids: string[]
        expires_at: Date
        accepted_at: Date | null
        revoked_at: Date | null
      }>(sql`select * from app.find_invitation(${tokenHash})`)
      const inv = res.rows[0]
      if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at) < new Date())
        throw badRequest("INVITATION_INVALID")

      const [existing] = await tx.select().from(users).where(eq(users.email, inv.email))
      let userId: string
      if (existing) {
        if (!(await this.passwords.verify(existing.passwordHash, input.password)))
          throw forbidden("INVALID_CREDENTIALS")
        userId = existing.id
      } else {
        const [u] = await tx
          .insert(users)
          .values({
            email: inv.email,
            fullName: input.fullName,
            passwordHash: await this.passwords.hash(input.password),
            // The invitation link proved control of the mailbox.
            emailVerifiedAt: new Date(),
          })
          .returning({ id: users.id })
        userId = u!.id
      }

      await setClinicContext(tx, inv.clinic_id)
      await tx
        .insert(memberships)
        .values({
          clinicId: inv.clinic_id,
          userId,
          role: inv.role as In<typeof inviteSchema>["role"],
          branchIds: inv.branch_ids,
        })
        .onConflictDoUpdate({
          target: [memberships.clinicId, memberships.userId],
          set: {
            role: inv.role as In<typeof inviteSchema>["role"],
            branchIds: inv.branch_ids,
            isActive: true,
          },
        })
      await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, inv.id))
      await this.audit.record(
        tx,
        { type: "anonymous", clinicId: inv.clinic_id, ip },
        {
          action: "invitation.accept",
          entityType: "invitation",
          entityId: inv.id,
          meta: { userId },
        },
      )
      this.memberships.invalidate(userId, inv.clinic_id)
      return { userId, clinicId: inv.clinic_id }
    })
  }

  // --- support access ---------------------------------------------------------

  grantSupport(actor: ClinicScopedActor, input: In<typeof supportGrantSchema>) {
    return this.db.tx(actor, async (tx) => {
      const [g] = await tx
        .insert(supportAccessGrants)
        .values({
          clinicId: actor.clinicId,
          grantedBy: actor.userId,
          scope: input.scope,
          reason: input.reason,
          expiresAt: new Date(Date.now() + input.hours * 3_600_000),
        })
        .returning()
      await this.audit.record(tx, actor, {
        action: "support.grant",
        entityType: "support_access_grant",
        entityId: g!.id,
        meta: { hours: input.hours, scope: input.scope },
      })
      return g
    })
  }

  listSupportGrants(actor: ClinicScopedActor) {
    return this.db.tx(actor, (tx) =>
      tx.select().from(supportAccessGrants).orderBy(desc(supportAccessGrants.createdAt)).limit(50),
    )
  }

  revokeSupport(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [g] = await tx
        .update(supportAccessGrants)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(supportAccessGrants.id, id),
            isNull(supportAccessGrants.revokedAt),
            gt(supportAccessGrants.expiresAt, new Date()),
          ),
        )
        .returning()
      if (!g) throw notFound()
      await this.audit.record(tx, actor, {
        action: "support.revoke",
        entityType: "support_access_grant",
        entityId: id,
      })
      return g
    })
  }

  // --- audit --------------------------------------------------------------------

  listAudit(actor: ClinicScopedActor, patientId?: string) {
    return this.db.tx(actor, (tx) =>
      tx
        .select()
        .from(auditLog)
        .where(patientId ? eq(auditLog.patientId, patientId) : undefined)
        .orderBy(desc(auditLog.occurredAt))
        .limit(200),
    )
  }
}
