/**
 * Clinic permission matrix (plan: Yetki modeli). Roles are fixed bundles of
 * permissions; custom roles (Kurumsal) will map to the same permission names.
 * The API enforces these; the web app uses them only to hide UI.
 */
export const PERMISSIONS = [
  "clinic.read",
  "clinic.settings.manage",
  "users.manage",
  "subscription.manage",
  "support.grant",
  "branches.manage",
  "patients.read",
  "patients.write",
  "patients.delete",
  "clinical.read",
  "clinical.write",
  "appointments.read",
  "appointments.write",
  "finance.collect",
  "finance.read",
  "finance.write",
  "reports.view",
  "reports.own",
  "inventory.read",
  "inventory.write",
  "messages.send",
  "audit.read",
] as const
export type Permission = (typeof PERMISSIONS)[number]

export const CLINIC_ROLES = ["owner", "admin", "doctor", "assistant", "accountant"] as const
export type ClinicRole = (typeof CLINIC_ROLES)[number]

const ALL = new Set<Permission>(PERMISSIONS)
const without = (...p: Permission[]) => new Set([...ALL].filter((x) => !p.includes(x)))

export const ROLE_PERMISSIONS: Record<ClinicRole, ReadonlySet<Permission>> = {
  owner: ALL,
  admin: without("subscription.manage", "support.grant"),
  doctor: new Set<Permission>([
    "clinic.read",
    "patients.read",
    "patients.write",
    "clinical.read",
    "clinical.write",
    "appointments.read",
    "appointments.write",
    "reports.own",
    "inventory.read",
  ]),
  assistant: new Set<Permission>([
    "clinic.read",
    "patients.read",
    "patients.write",
    "clinical.read",
    "appointments.read",
    "appointments.write",
    "finance.collect",
    "inventory.read",
    "inventory.write",
    "messages.send",
  ]),
  accountant: new Set<Permission>([
    "clinic.read",
    "patients.read",
    "finance.collect",
    "finance.read",
    "finance.write",
    "reports.view",
    "inventory.read",
    "messages.send",
  ]),
}

/** Roles that must use two-factor authentication before touching data. */
export const MFA_REQUIRED_ROLES: ReadonlySet<ClinicRole> = new Set(["owner", "admin", "doctor"])

/** Roles that always see every branch, regardless of membership.branch_ids. */
export const ALL_BRANCH_ROLES: ReadonlySet<ClinicRole> = new Set(["owner", "admin"])

export function hasPermission(role: ClinicRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission)
}
