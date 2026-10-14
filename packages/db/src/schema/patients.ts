import { sql } from "drizzle-orm"
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { app, bytea, createdAt, id, tstz, updatedAt } from "./_common.js"
import { clinics } from "./tenancy.js"
import { users } from "./identity.js"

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

export const patientFiles = app.table(
  "patient_files",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    kind: text("kind").notNull(),
    s3Key: text("s3_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    teeth: smallint("teeth")
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    takenAt: tstz("taken_at"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: tstz("deleted_at"),
  },
  (t) => [
    foreignKey({
      name: "patient_files_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    index("patient_files_patient_id_idx").on(t.patientId, t.createdAt),
    check("patient_files_kind_check", sql`${t.kind} in ('xray', 'photo', 'document', 'dicom')`),
  ],
)
