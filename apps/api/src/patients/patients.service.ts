import { Inject, Injectable } from "@nestjs/common"
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm"
import type { ListPatientsInput, PatientInput, UpdatePatientInput } from "@clinic/contracts"
import { animalProfiles, clients, patients } from "@clinic/db"
import type { ClinicScopedActor, PlatformActor } from "../common/actor.js"
import { encrypt, hmac } from "../common/crypto.js"
import { conflict, notFound } from "../common/errors.js"
import { isUniqueViolation } from "../common/pg-error.js"
import { normalizePhone } from "../common/phone.js"
import { ENV, type Env } from "../config/env.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"

/** Columns returned to clients. The national id is never sent back, only a mask. */
const publicColumns = {
  id: patients.id,
  fileNo: patients.fileNo,
  firstName: patients.firstName,
  lastName: patients.lastName,
  phoneE164: patients.phoneE164,
  email: patients.email,
  birthDate: patients.birthDate,
  gender: patients.gender,
  address: patients.address,
  source: patients.source,
  referredBy: patients.referredBy,
  notes: patients.notes,
  clientId: patients.clientId,
  kvkkConsentAt: patients.kvkkConsentAt,
  marketingConsentAt: patients.marketingConsentAt,
  hasNationalId: sql<boolean>`${patients.nationalIdHash} is not null`,
  version: patients.version,
  createdAt: patients.createdAt,
  updatedAt: patients.updatedAt,
}

const listColumns = {
  id: patients.id,
  fileNo: patients.fileNo,
  firstName: patients.firstName,
  lastName: patients.lastName,
  phoneE164: patients.phoneE164,
  createdAt: patients.createdAt,
  /** Veterinary clinics (K-045); null for dental patients. */
  animal: { species: animalProfiles.species, breed: animalProfiles.breed },
  owner: {
    id: clients.id,
    kind: clients.kind,
    firstName: clients.firstName,
    lastName: clients.lastName,
  },
}

@Injectable()
export class PatientsService {
  private readonly encKey: Buffer
  private readonly lookupKey: Buffer

  constructor(
    @Inject(ENV) env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {
    this.encKey = Buffer.from(env.DATA_ENCRYPTION_KEY, "base64")
    this.lookupKey = Buffer.from(env.LOOKUP_HMAC_KEY, "base64")
  }

  create(actor: ClinicScopedActor, input: PatientInput) {
    return this.db.tx(actor, (tx) => this.insert(tx, actor, input))
  }

  /** Shared by create and the import (K-036), inside the caller's transaction. */
  async insert(
    tx: Tx,
    actor: ClinicScopedActor,
    input: PatientInput & { externalRef?: string; clientId?: string },
    imported = false,
  ) {
    const now = new Date()
    const fileNo = await tx.execute<{ n: string }>(
      sql`select app.next_counter(${actor.clinicId}::uuid, 'patient_file_no') as n`,
    )
    const [p] = await tx
      .insert(patients)
      .values({
        clinicId: actor.clinicId,
        fileNo: Number(fileNo.rows[0]!.n),
        firstName: input.firstName,
        lastName: input.lastName,
        phoneE164: normalizePhone(input.phone),
        email: input.email,
        birthDate: input.birthDate,
        gender: input.gender,
        ...this.nationalId(input.nationalId),
        address: input.address,
        source: input.source,
        referredBy: input.referredBy,
        notes: input.notes,
        externalRef: input.externalRef,
        clientId: input.clientId,
        kvkkConsentAt: input.kvkkConsent ? now : null,
        marketingConsentAt: input.marketingConsent ? now : null,
        createdBy: actor.userId,
      })
      .returning(publicColumns)
      .catch((e: unknown) => {
        if (isUniqueViolation(e, "patients_clinic_id_national_id_hash_key"))
          throw conflict("NATIONAL_ID_EXISTS")
        throw e
      })
    await this.audit.record(tx, actor, {
      action: "patient.create",
      entityType: "patient",
      entityId: p!.id,
      patientId: p!.id,
      ...(imported ? { meta: { imported: true } } : {}),
    })
    return p!
  }

  /**
   * An existing patient the import row describes (K-036): same old-program
   * number, same TC kimlik no, or same phone and name. Returns what matched.
   */
  async findExisting(
    tx: Tx,
    row: {
      externalRef?: string
      nationalId?: string
      phoneE164?: string | null
      firstName?: string
      lastName?: string
    },
  ): Promise<{ id: string; by: "ref" | "national_id" | "phone_name" | "phone" | "name" } | null> {
    const alive = isNull(patients.deletedAt)
    if (row.externalRef) {
      const [p] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(alive, eq(patients.externalRef, row.externalRef)))
      if (p) return { id: p.id, by: "ref" }
    }
    if (row.nationalId) {
      const [p] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(alive, eq(patients.nationalIdHash, hmac(this.lookupKey, row.nationalId))))
      if (p) return { id: p.id, by: "national_id" }
    }
    const name =
      row.firstName && row.lastName
        ? sql`app.normalize_search(${patients.firstName} || ' ' || ${patients.lastName}) = app.normalize_search(${`${row.firstName} ${row.lastName}`})`
        : undefined
    if (row.phoneE164) {
      const matches = await tx
        .select({ id: patients.id, sameName: name ?? sql<boolean>`false` })
        .from(patients)
        .where(and(alive, eq(patients.phoneE164, row.phoneE164)))
      const same = matches.find((m) => m.sameName)
      if (same) return { id: same.id, by: "phone_name" }
      // Appointments only send a phone: one patient with it is a match.
      if (!name && matches.length === 1) return { id: matches[0]!.id, by: "phone" }
      return null
    }
    if (name) {
      const matches = await tx.select({ id: patients.id }).from(patients).where(and(alive, name))
      if (matches.length === 1) return { id: matches[0]!.id, by: "name" }
    }
    return null
  }

  /**
   * Turkish-aware search over name, phone and file no (trigram index), newest first,
   * cursor = id of the last row (UUIDv7 ids sort by creation time), or a
   * numbered `page` with the total match count for page links.
   */
  list(actor: ClinicScopedActor | PlatformActor, input: ListPatientsInput, clinicId?: string) {
    return this.db.tx(
      actor,
      async (tx) => {
        const conditions = [isNull(patients.deletedAt)]
        if (input.q) {
          const digits = input.q.replace(/\D/g, "")
          const term =
            digits.length >= 4 && digits.length === input.q.replace(/[\s()+-]/g, "").length
              ? digits.replace(/^0/, "")
              : input.q
          const like = (col: unknown) =>
            sql`${col} like '%' || app.normalize_search(${term}) || '%'`
          // An animal is also found by its owner's name or phone (K-045).
          const text =
            actor.type === "user" && actor.vertical === "vet"
              ? or(
                  like(patients.searchText),
                  sql`exists (select 1 from ${clients} where ${clients.id} = ${patients.clientId}
                       and ${like(clients.searchText)})`,
                )!
              : like(patients.searchText)
          // A short number is also a file no; "#12" is only a file no (K-053).
          const fileNo = /^#?\d{1,12}$/.test(input.q) ? Number(input.q.replace("#", "")) : null
          conditions.push(
            fileNo === null
              ? text
              : input.q.startsWith("#")
                ? eq(patients.fileNo, fileNo)
                : or(text, eq(patients.fileNo, fileNo))!,
          )
        }
        const select = () =>
          tx
            .select(listColumns)
            .from(patients)
            .leftJoin(animalProfiles, eq(animalProfiles.patientId, patients.id))
            .leftJoin(
              clients,
              and(eq(clients.clinicId, patients.clinicId), eq(clients.id, patients.clientId)),
            )
        if (input.page) {
          const items = await select()
            .where(and(...conditions))
            .orderBy(desc(patients.id))
            .limit(input.limit)
            .offset((input.page - 1) * input.limit)
          const [count] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(patients)
            .where(and(...conditions))
          const more = input.page * input.limit < count!.n
          return { items, nextCursor: more ? items.at(-1)!.id : null, total: count!.n }
        }
        if (input.cursor) conditions.push(lt(patients.id, input.cursor))
        const rows = await select()
          .where(and(...conditions))
          .orderBy(desc(patients.id))
          .limit(input.limit + 1)
        const hasMore = rows.length > input.limit
        const items = hasMore ? rows.slice(0, input.limit) : rows
        return { items, nextCursor: hasMore ? items.at(-1)!.id : null }
      },
      clinicId,
    )
  }

  /**
   * Dashboard numbers: total, new in the last 30 days (and the 30 before, for
   * the trend) and new patients per month for the last 6 months, in the
   * clinic's time zone. RLS limits every count to the actor's clinic.
   */
  stats(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const totals = await tx.execute<{ total: number; last30: number; prev30: number }>(sql`
        select count(*)::int as total,
               count(*) filter (where created_at > now() - interval '30 days')::int as last30,
               count(*) filter (where created_at <= now() - interval '30 days'
                                  and created_at > now() - interval '60 days')::int as prev30
        from app.patients where deleted_at is null`)
      const monthly = await tx.execute<{ month: string; count: number }>(sql`
        with tz as (select timezone from app.clinics where id = ${actor.clinicId}),
        months as (
          select generate_series(
            date_trunc('month', now() at time zone (select timezone from tz)) - interval '5 months',
            date_trunc('month', now() at time zone (select timezone from tz)),
            interval '1 month') as m)
        select to_char(months.m, 'YYYY-MM') as month, count(p.id)::int as count
        from months
        left join app.patients p
          on p.deleted_at is null
         and date_trunc('month', p.created_at at time zone (select timezone from tz)) = months.m
        group by months.m order by months.m`)
      const t = totals.rows[0]!
      return {
        total: t.total,
        last30Days: t.last30,
        previous30Days: t.prev30,
        monthly: monthly.rows,
      }
    })
  }

  /** Every view of a patient record is audited (KVKK: who saw which patient). */
  get(actor: ClinicScopedActor | PlatformActor, id: string, clinicId?: string) {
    return this.db.tx(
      actor,
      async (tx) => {
        const [p] = await tx
          .select(publicColumns)
          .from(patients)
          .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
        if (!p) throw notFound()
        await this.audit.record(tx, actor, {
          action: "patient.view",
          clinicId: clinicId ?? (actor.type === "user" ? actor.clinicId : null),
          entityType: "patient",
          entityId: id,
          patientId: id,
        })
        return p
      },
      clinicId,
    )
  }

  /** Optimistic locking: the client sends the version it edited. */
  update(actor: ClinicScopedActor, id: string, input: UpdatePatientInput) {
    return this.db.tx(actor, (tx) => this.updateIn(tx, actor, id, input))
  }

  /** Update inside the caller's transaction (also used for animals, K-045). */
  async updateIn(
    tx: Tx,
    actor: ClinicScopedActor,
    id: string,
    input: UpdatePatientInput & { clientId?: string },
  ) {
    {
      const { version, kvkkConsent, marketingConsent, nationalId, phone, ...rest } = input
      const now = new Date()
      const [p] = await tx
        .update(patients)
        .set({
          ...rest,
          ...(phone !== undefined ? { phoneE164: normalizePhone(phone) } : {}),
          ...(nationalId !== undefined ? this.nationalId(nationalId ?? undefined) : {}),
          ...(kvkkConsent !== undefined ? { kvkkConsentAt: kvkkConsent ? now : null } : {}),
          ...(marketingConsent !== undefined
            ? { marketingConsentAt: marketingConsent ? now : null }
            : {}),
          version: sql`${patients.version} + 1`,
        })
        .where(and(eq(patients.id, id), eq(patients.version, version), isNull(patients.deletedAt)))
        .returning(publicColumns)
      if (!p) {
        const [exists] = await tx
          .select({ id: patients.id })
          .from(patients)
          .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
        throw exists ? conflict("VERSION_CONFLICT") : notFound()
      }
      await this.audit.record(tx, actor, {
        action: "patient.update",
        entityType: "patient",
        entityId: id,
        patientId: id,
        meta: { fields: Object.keys(input).filter((k) => k !== "version") },
      })
      return p
    }
  }

  /**
   * An animal's last name and phone are copies of its owner's (K-045): search,
   * reminders and lists keep working without knowing about owners.
   */
  async syncOwner(
    tx: Tx,
    clientId: string,
    owner: { firstName: string; lastName: string | null; phoneE164: string | null },
  ) {
    await tx
      .update(patients)
      .set({
        lastName: owner.lastName ?? owner.firstName,
        phoneE164: owner.phoneE164,
        version: sql`${patients.version} + 1`,
      })
      .where(and(eq(patients.clientId, clientId), isNull(patients.deletedAt)))
  }

  /** Soft delete; records are purged after the legal retention period (docs/HUKUK.md). */
  remove(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx
        .update(patients)
        .set({ deletedAt: new Date() })
        .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
        .returning({ id: patients.id })
      if (!p) throw notFound()
      await this.audit.record(tx, actor, {
        action: "patient.delete",
        entityType: "patient",
        entityId: id,
        patientId: id,
      })
    })
  }

  private nationalId(value: string | undefined) {
    if (!value) return { nationalIdEnc: null, nationalIdHash: null }
    return {
      nationalIdEnc: encrypt(this.encKey, value),
      nationalIdHash: hmac(this.lookupKey, value),
    }
  }
}
