import { applyDecorators, SetMetadata } from "@nestjs/common"
import { ApiExtension, ApiTags } from "@nestjs/swagger"
import type { ClinicVertical, Permission } from "@clinic/contracts"
import { ApiClinicAuth, ApiPlatformAuth } from "./openapi.js"

// Each decorator sets the metadata AuthGuard enforces and documents the same
// rule in OpenAPI, so the docs cannot claim something the guard does not do.

export const PUBLIC = "auth:public"
export const PLATFORM = "auth:platform"
export const PERMISSION = "auth:permission"
export const ALLOW_WITHOUT_MFA = "auth:allow-without-mfa"
export const CLINIC_OPTIONAL = "auth:clinic-optional"
export const VERTICAL = "auth:vertical"

/** No session required (signup, login, invitation acceptance, health). */
export const Public = () => SetMetadata(PUBLIC, true)

/** Controller for the platform (Super Admin) API: uses platform cookies and actors. */
export const PlatformApi = () =>
  applyDecorators(SetMetadata(PLATFORM, true), ApiTags("platform"), ApiPlatformAuth())

/** Requires a selected clinic, an active membership and this permission. */
export const RequirePermission = (permission: Permission) =>
  applyDecorators(
    SetMetadata(PERMISSION, permission),
    ApiClinicAuth(),
    ApiExtension("x-required-permission", permission),
  )

/** Reachable before two-factor setup is finished (TOTP enrolment, me, logout). */
export const AllowWithoutMfa = () => SetMetadata(ALLOW_WITHOUT_MFA, true)

/** Authenticated clinic route that does not need a selected clinic (me, switch clinic). */
export const ClinicOptional = () =>
  applyDecorators(SetMetadata(CLINIC_OPTIONAL, true), ApiClinicAuth())

/** Only for clinics of this kind (K-044); others get 403 VERTICAL_MISMATCH. Combine with @RequirePermission. */
export const ForVertical = (vertical: ClinicVertical) =>
  applyDecorators(SetMetadata(VERTICAL, vertical), ApiExtension("x-required-vertical", vertical))
