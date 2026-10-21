import { sql } from "drizzle-orm"
import { boolean, check, foreignKey, index, text, unique, uuid } from "drizzle-orm/pg-core"
import { app, bytea, createdAt, id, tstz, updatedAt } from "./_common.js"
import { users } from "./identity.js"
import { patients } from "./patients.js"
import { clinics, memberships } from "./tenancy.js"

export const MESSAGE_CHANNELS = ["whatsapp", "sms"] as const
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number]
export const MESSAGE_PURPOSES = [
  "appointment_reminder",
  "payment_reminder",
  "installment_reminder",
  "no_show",
  "recall",
  "birthday",
  "vaccine_due",
  "general",
] as const
export type MessagePurpose = (typeof MESSAGE_PURPOSES)[number]
/** prepared: waiting for the member to send it by hand; queued: handed to a provider. */
export const MESSAGE_STATUSES = ["prepared", "queued", "sent", "failed", "cancelled"] as const
export type MessageStatus = (typeof MESSAGE_STATUSES)[number]

const PURPOSE_CHECK = (col: unknown) =>
  sql`${col} in ('appointment_reminder', 'payment_reminder', 'installment_reminder', 'no_show', 'recall', 'birthday', 'vaccine_due', 'general')`

/** Clinic message texts with {placeholders} (K-032). Tenant data. */
export const messageTemplates = app.table(
  "message_templates",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<MessagePurpose>().notNull(),
    name: text("name").notNull(),
    channel: text("channel").$type<MessageChannel>().notNull().default("whatsapp"),
    body: text("body").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("message_templates_clinic_id_idx").on(t.clinicId),
    check("message_templates_purpose_check", PURPOSE_CHECK(t.purpose)),
    check("message_templates_channel_check", sql`${t.channel} in ('whatsapp', 'sms')`),
  ],
)

/**
 * Every message to a patient (K-032): the text as sent, so it is patient
 * data (PHI policy). `relatedId` (appointment, instalment …) shows whether a
 * reminder already went out.
 */
export const messages = app.table(
  "messages",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    templateId: uuid("template_id"),
    purpose: text("purpose").$type<MessagePurpose>().notNull(),
    channel: text("channel").$type<MessageChannel>().notNull(),
    /** E.164 at the time of sending. */
    toPhone: text("to_phone").notNull(),
    body: text("body").notNull(),
    /** manual = opened in WhatsApp / the phone by the member; otherwise the provider's name. */
    provider: text("provider").notNull().default("manual"),
    providerRef: text("provider_ref"),
    status: text("status").$type<MessageStatus>().notNull().default("prepared"),
    error: text("error"),
    relatedId: uuid("related_id"),
    sentAt: tstz("sent_at"),
    memberId: uuid("member_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "messages_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "messages_member_fk",
      columns: [t.clinicId, t.memberId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    foreignKey({
      name: "messages_template_fk",
      columns: [t.templateId],
      foreignColumns: [messageTemplates.id],
    }).onDelete("set null"),
    index("messages_clinic_id_created_at_idx").on(t.clinicId, t.createdAt),
    index("messages_patient_id_idx").on(t.patientId, t.createdAt),
    index("messages_related_id_idx")
      .on(t.relatedId)
      .where(sql`related_id is not null`),
    check("messages_purpose_check", PURPOSE_CHECK(t.purpose)),
    check("messages_channel_check", sql`${t.channel} in ('whatsapp', 'sms')`),
    check(
      "messages_status_check",
      sql`${t.status} in ('prepared', 'queued', 'sent', 'failed', 'cancelled')`,
    ),
  ],
)

export const SMS_PROVIDERS = ["netgsm"] as const
export type SmsProviderName = (typeof SMS_PROVIDERS)[number]

/**
 * A clinic's own SMS account (K-041): Netgsm user, sender header and the
 * password encrypted with DATA_ENCRYPTION_KEY. One row per kind. Tenant data;
 * the secret never leaves the API.
 */
export const clinicIntegrations = app.table(
  "clinic_integrations",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"sms">().notNull(),
    provider: text("provider").$type<SmsProviderName>().notNull(),
    username: text("username").notNull(),
    /** Sender name (başlık) approved by the provider. */
    header: text("header").notNull(),
    secret: bytea("secret").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(false),
    /** Last successful test message. */
    verifiedAt: tstz("verified_at"),
    /** Provider error code of the last failed call, for the settings screen. */
    lastError: text("last_error"),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("clinic_integrations_clinic_id_kind_key").on(t.clinicId, t.kind),
    check("clinic_integrations_kind_check", sql`${t.kind} in ('sms')`),
    check("clinic_integrations_provider_check", sql`${t.provider} in ('netgsm')`),
  ],
)
