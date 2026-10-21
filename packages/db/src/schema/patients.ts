import { sql } from "drizzle-orm"
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { app, bytea, createdAt, id, tstz, updatedAt } from "./_common.js"
import { clinics, memberships } from "./tenancy.js"
import { users } from "./identity.js"

export const CLIENT_KINDS = ["person", "organization"] as const
export type ClientKind = (typeof CLIENT_KINDS)[number]

/**
 * Animal owners in veterinary clinics (K-045): a person, or an organisation
 * such as a shelter or municipality. Core table so it can later serve as the
 * guardian / payer of a dental patient too.
 */
export const clients = app.table(
  "clients",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    /** Per-clinic number from clinic_counters('client_file_no'). */
    fileNo: bigint("file_no", { mode: "number" }).notNull(),
    kind: text("kind").$type<ClientKind>().notNull().default("person"),
    /** Organisation name when kind = organization. */
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    phoneE164: text("phone_e164"),
    email: text("email"),
    /** TC kimlik no, encrypted like the patients' (KVKK). */
    nationalIdEnc: bytea("national_id_enc"),
    nationalIdHash: text("national_id_hash"),
    address: text("address"),
    notes: text("notes"),
    kvkkConsentAt: tstz("kvkk_consent_at"),
    marketingConsentAt: tstz("marketing_consent_at"),
    searchText: text("search_text").generatedAlwaysAs(
      sql`app.normalize_search(first_name || ' ' || coalesce(last_name, '') || ' ' || coalesce(phone_e164, ''))`,
    ),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: tstz("deleted_at"),
  },
  (t) => [
    unique("clients_clinic_id_id_key").on(t.clinicId, t.id),
    uniqueIndex("clients_clinic_id_file_no_key").on(t.clinicId, t.fileNo),
    uniqueIndex("clients_clinic_id_national_id_hash_key")
      .on(t.clinicId, t.nationalIdHash)
      .where(sql`national_id_hash is not null and deleted_at is null`),
    index("clients_clinic_id_phone_idx").on(t.clinicId, t.phoneE164),
    index("clients_search_text_trgm_idx").using("gin", sql`search_text gin_trgm_ops`),
    check("clients_kind_check", sql`${t.kind} in ('person', 'organization')`),
    check(
      "clients_person_last_name_check",
      sql`${t.kind} = 'organization' or ${t.lastName} is not null`,
    ),
  ],
)

export const patients = app.table(
  "patients",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    /** Human-friendly per-clinic number from clinic_counters('patient_file_no'). */
    fileNo: bigint("file_no", { mode: "number" }).notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    phoneE164: text("phone_e164"),
    email: text("email"),
    birthDate: date("birth_date"),
    gender: text("gender"),
    /** TC kimlik no: AES-256-GCM ciphertext + HMAC for exact lookup (KVKK). */
    nationalIdEnc: bytea("national_id_enc"),
    nationalIdHash: text("national_id_hash"),
    address: text("address"),
    /** Acquisition source: instagram, google, referral, walk_in … */
    source: text("source"),
    referredBy: text("referred_by"),
    notes: text("notes"),
    /**
     * Owner of an animal patient (K-045); null in dental clinics. The animal's
     * last name and phone are copies of the owner's, kept in sync by the
     * veterinary module, so search, reminders and lists work unchanged.
     */
    clientId: uuid("client_id"),
    /** Patient number in the program the clinic moved from (K-036); links imported appointments. */
    externalRef: text("external_ref"),
    kvkkConsentAt: tstz("kvkk_consent_at"),
    marketingConsentAt: tstz("marketing_consent_at"),
    /** Turkish-aware, accent-free "first last phone" for trigram search. */
    searchText: text("search_text").generatedAlwaysAs(
      sql`app.normalize_search(first_name || ' ' || last_name || ' ' || coalesce(phone_e164, ''))`,
    ),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: tstz("deleted_at"),
  },
  (t) => [
    unique("patients_clinic_id_id_key").on(t.clinicId, t.id),
    uniqueIndex("patients_clinic_id_file_no_key").on(t.clinicId, t.fileNo),
    uniqueIndex("patients_clinic_id_national_id_hash_key")
      .on(t.clinicId, t.nationalIdHash)
      .where(sql`national_id_hash is not null and deleted_at is null`),
    index("patients_clinic_id_phone_idx").on(t.clinicId, t.phoneE164),
    foreignKey({
      name: "patients_client_fk",
      columns: [t.clinicId, t.clientId],
      foreignColumns: [clients.clinicId, clients.id],
    }),
    index("patients_client_id_idx")
      .on(t.clientId)
      .where(sql`client_id is not null`),
    uniqueIndex("patients_clinic_id_external_ref_key")
      .on(t.clinicId, t.externalRef)
      .where(sql`external_ref is not null and deleted_at is null`),
    index("patients_search_text_trgm_idx").using("gin", sql`search_text gin_trgm_ops`),
    check(
      "patients_gender_check",
      sql`${t.gender} is null or ${t.gender} in ('female', 'male', 'other')`,
    ),
  ],
)

/** Shape is defined by `anamnesisSchema` in @clinic/contracts (K-021). */
export type Anamnesis = Record<string, unknown>

/** Append-only medical history; the latest row is the current anamnesis. */
export const patientAnamnesis = app.table(
  "patient_anamnesis",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    data: jsonb("data").$type<Anamnesis>().notNull(),
    recordedBy: uuid("recorded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "patient_anamnesis_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    index("patient_anamnesis_patient_id_idx").on(t.patientId, t.createdAt),
  ],
)

export const PATIENT_FILE_KINDS = [
  "xray_panoramic",
  "xray_periapical",
  "xray_bitewing",
  "xray_cephalometric",
  "cbct",
  "photo_intraoral",
  "photo_extraoral",
  "scan",
  "document",
  "consent",
  "lab",
  "other",
] as const
export type PatientFileKind = (typeof PATIENT_FILE_KINDS)[number]
/** pending: row created, the browser is still uploading; ready: object confirmed in storage. */
export type PatientFileStatus = "pending" | "ready"

/**
 * X-rays, photos and documents of a patient (K-035). The bytes live in object
 * storage (S3 in AWS, a local folder in development); browsers upload and
 * download them with short-lived signed URLs. Soft delete: the object is kept
 * for the legal retention period.
 */
export const patientFiles = app.table(
  "patient_files",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    kind: text("kind").$type<PatientFileKind>().notNull(),
    /** Storage key `clinics/<clinic>/patients/<patient>/<id>`; never built from user input. */
    s3Key: text("s3_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    teeth: smallint("teeth")
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    takenAt: tstz("taken_at"),
    /** Shown in the list; the original file name when left empty. */
    title: text("title"),
    notes: text("notes"),
    /** Small JPEG preview the browser makes for images (storage key). */
    thumbKey: text("thumb_key"),
    status: text("status").$type<PatientFileStatus>().notNull().default("pending"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: tstz("deleted_at"),
  },
  (t) => [
    foreignKey({
      name: "patient_files_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    index("patient_files_patient_id_idx").on(t.patientId, t.createdAt),
    check(
      "patient_files_kind_v2_check",
      sql`${t.kind} in ('xray_panoramic', 'xray_periapical', 'xray_bitewing', 'xray_cephalometric', 'cbct', 'photo_intraoral', 'photo_extraoral', 'scan', 'document', 'consent', 'lab', 'other')`,
    ),
    check("patient_files_status_check", sql`${t.status} in ('pending', 'ready')`),
  ],
)

/**
 * Which doctors a patient belongs to, for the "doctors see only their own
 * patients" clinic setting (K-037). Filled by database triggers only (patient
 * created by, appointment or treatment plan doctor); links are never removed.
 * RLS is enabled but not forced so the SECURITY DEFINER check can read it.
 */
export const patientCareTeam = app.table(
  "patient_care_team",
  {
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.clinicId, t.membershipId, t.patientId] }),
    foreignKey({
      name: "patient_care_team_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "patient_care_team_membership_fk",
      columns: [t.clinicId, t.membershipId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }).onDelete("cascade"),
  ],
)
