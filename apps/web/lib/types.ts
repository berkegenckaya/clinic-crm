import type {
  ClientKind,
  ClinicFeature,
  ClinicRole,
  ClinicVertical,
  Permission,
  Species,
} from "@clinic/contracts"

// Response shapes of the API. Request shapes come from @clinic/contracts;
// responses are not in the OpenAPI document yet (docs/BACKLOG.md).

export type Me = {
  user: {
    id: string
    email: string
    fullName: string
    emailVerified: boolean
    totpEnabled: boolean
  }
  clinics: { clinicId: string; clinicName: string; clinicStatus: string; role: ClinicRole }[]
  currentClinicId: string | null
  /** Kind of the current clinic (K-044). */
  vertical: ClinicVertical | null
  role: ClinicRole | null
  permissions: Permission[]
  /** Modules the platform switched off for the current clinic (K-034). */
  disabledFeatures: ClinicFeature[]
  mfaVerified: boolean
  mfaRequired: boolean
}

export type Clinic = {
  id: string
  name: string
  slug: string
  timezone: string
  status: "trial" | "active" | "suspended" | "cancelled"
  trialEndsAt: string | null
  settings: {
    doctorPatientScope?: "all" | "own"
    slotMinutes?: 10 | 15 | 20 | 30
    aiAssistant?: boolean
    vaccineReminderDays?: number
    reminderRepeatDays?: number
    reminderMaxCount?: number
    examCatalogId?: string | null
  }
}

export type WorkingHours = Partial<
  Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", { open: string; close: string }[]>
>

export type Branch = {
  id: string
  name: string
  phoneE164: string | null
  address: string | null
  workingHours: WorkingHours
  isActive: boolean
}

export type Unit = { id: string; branchId: string; name: string; isActive: boolean }

export type Member = {
  id: string
  userId: string
  fullName: string
  email: string
  role: ClinicRole
  branchIds: string[]
  isActive: boolean
}

export type PatientListItem = {
  id: string
  fileNo: number
  firstName: string
  lastName: string
  phoneE164: string | null
  createdAt: string
  /** Veterinary clinics (K-045); null for dental patients. */
  animal?: { species: Species; breed: string | null } | null
  owner?: OwnerRef | null
}

export type Patient = PatientListItem & {
  email: string | null
  birthDate: string | null
  gender: "female" | "male" | "other" | null
  address: string | null
  source: string | null
  referredBy: string | null
  notes: string | null
  kvkkConsentAt: string | null
  marketingConsentAt: string | null
  hasNationalId: boolean
  /** Owner of an animal (veterinary, K-045). */
  clientId: string | null
  version: number
  updatedAt: string
}

// --- veterinary (K-045) -----------------------------------------------------

export type OwnerRef = { id: string; kind: ClientKind; firstName: string; lastName: string | null }

export type ClientListItem = OwnerRef & {
  fileNo: number
  phoneE164: string | null
  createdAt: string
  petCount: number
  /** Sum of the animals' balances; null when the role does not see money. */
  balance: number | null
}

export type Client = OwnerRef & {
  fileNo: number
  phoneE164: string | null
  email: string | null
  address: string | null
  notes: string | null
  kvkkConsentAt: string | null
  marketingConsentAt: string | null
  hasNationalId: boolean
  version: number
  createdAt: string
  updatedAt: string
}

export type ClientAnimal = {
  id: string
  fileNo: number
  name: string
  gender: "female" | "male" | "other" | null
  birthDate: string | null
  species: Species | null
  breed: string | null
  neutered: boolean | null
  deceasedAt: string | null
  balance: number | null
}

export type ClientDetail = Client & { animals: ClientAnimal[]; balance: number | null }

export type AnimalProfile = {
  species: Species
  breed: string | null
  color: string | null
  neutered: boolean
  microchipNo: string | null
  alerts: string[]
  deceasedAt: string | null
}

/** Both null for a patient registered without them (import, assistant). */
export type AnimalInfo = {
  profile: AnimalProfile | null
  owner: (OwnerRef & { fileNo: number; phoneE164: string | null }) | null
}

export type Page<T> = { items: T[]; nextCursor: string | null; total?: number }

export type PatientStats = {
  total: number
  last30Days: number
  previous30Days: number
  monthly: { month: string; count: number }[]
}

export type SupportGrant = {
  id: string
  scope: "read" | "write"
  reason: string | null
  expiresAt: string
  revokedAt: string | null
  createdAt: string
}

export type AuditEntry = {
  id: number
  occurredAt: string
  actorType: "user" | "platform" | "system" | "anonymous"
  actorId: string | null
  action: string
  entityType: string | null
  patientId: string | null
  meta: Record<string, unknown>
}

export type AppointmentStatus = "scheduled" | "arrived" | "completed" | "cancelled" | "no_show"

export type Appointment = {
  id: string
  branchId: string
  unitId: string
  doctorId: string | null
  doctorName: string | null
  patientId: string
  patient: { fileNo: number; firstName: string; lastName: string; phoneE164: string | null }
  /** Veterinary clinics (K-053); null for dental patients. */
  animal?: { species: Species } | null
  owner?: Omit<OwnerRef, "id"> | null
  startsAt: string
  endsAt: string
  status: AppointmentStatus
  title: string | null
  notes: string | null
  version: number
  createdAt: string
}

export type AppointmentConflict = {
  id: string
  unitId: string
  doctorId: string | null
  startsAt: string
  endsAt: string
  unit: boolean
  doctor: boolean
  /** The same patient already has an appointment then (K-053). */
  patient?: boolean
}

export type AnamnesisRecord = {
  id: string
  data: import("@clinic/contracts").AnamnesisData
  recordedByName: string | null
  createdAt: string
}
