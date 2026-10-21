import { createParamDecorator, type ExecutionContext } from "@nestjs/common"
import type { ClinicRole, ClinicVertical } from "@clinic/contracts"

/** Who is making the request. Set by the auth guards, read by services and RLS. */
export type ClinicActor = {
  type: "user"
  userId: string
  sessionId: string
  clinicId: string | null
  membershipId: string | null
  role: ClinicRole | null
  /** True when this session passed a TOTP check. */
  mfa: boolean
  ip: string | null
  /** Doctor limited to their own patients by the clinic setting (K-037). */
  ownPatientsOnly?: boolean
  /** Kind of the selected clinic (K-044); set together with clinicId. */
  vertical?: ClinicVertical
}

export type PlatformActor = {
  type: "platform"
  adminId: string
  sessionId: string
  mfa: boolean
  ip: string | null
}

/** Database-level context for requests without a logged-in user. */
export type SystemActor = {
  type: "system" | "anonymous"
  clinicId: string | null
  ip: string | null
}

export type Actor = ClinicActor | PlatformActor | SystemActor

/** A clinic actor that has selected a clinic. */
export type ClinicScopedActor = ClinicActor & {
  clinicId: string
  membershipId: string
  role: ClinicRole
}

export const anonymous = (ip: string | null = null): SystemActor => ({
  type: "anonymous",
  clinicId: null,
  ip,
})

/**
 * RLS context for internal lookups on behalf of a user (membership checks,
 * clinic selection) where no request actor exists yet.
 */
export const userContext = (userId: string, clinicId: string | null): ClinicActor => ({
  type: "user",
  userId,
  sessionId: "",
  clinicId,
  membershipId: null,
  role: null,
  mfa: false,
  ip: null,
})

type WithActor = { actor?: Actor }

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<WithActor>().actor
})
