import { Inject, Injectable } from "@nestjs/common"
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm"
import {
  hasPermission,
  type ClientInput,
  type ListClientsInput,
  type UpdateClientInput,
} from "@clinic/contracts"
import { animalProfiles, clients, patients } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { encrypt, hmac } from "../common/crypto.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { isUniqueViolation } from "../common/pg-error.js"
import { normalizePhone } from "../common/phone.js"
import { ENV, type Env } from "../config/env.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { FinanceService } from "../finance/finance.service.js"
import { PatientsService } from "../patients/patients.service.js"

/** Columns returned to clients. The national id is never sent back, only a mask. */
const clientColumns = {
  id: clients.id,
  fileNo: clients.fileNo,
  kind: clients.kind,
  firstName: clients.firstName,
  lastName: clients.lastName,
  phoneE164: clients.phoneE164,
  email: clients.email,
  address: clients.address,
  notes: clients.notes,
  kvkkConsentAt: clients.kvkkConsentAt,
  marketingConsentAt: clients.marketingConsentAt,
  hasNationalId: sql<boolean>`${clients.nationalIdHash} is not null`,
  version: clients.version,
  createdAt: clients.createdAt,
  updatedAt: clients.updatedAt,
}

const alive = isNull(clients.deletedAt)

/**
 * Animal owners of veterinary clinics (K-045). An owner's balance is the sum
 * of their animals' balances; money is still collected per animal.
 */
@Injectable()
export class ClientsService {
  private readonly encKey: Buffer
  private readonly lookupKey: Buffer

  constructor(
    @Inject(ENV) env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly patients: PatientsService,
    private readonly finance: FinanceService,
  ) {
    this.encKey = Buffer.from(env.DATA_ENCRYPTION_KEY, "base64")
    this.lookupKey = Buffer.from(env.LOOKUP_HMAC_KEY, "base64")
  }

  /** Name, phone or an animal's name; newest first, numbered pages. */
  list(actor: ClinicScopedActor, input: ListClientsInput) {
    return this.db.tx(actor, async (tx) => {
      const conditions = [alive]
      if (input.q) {
        const digits = input.q.replace(/\D/g, "")
        const term =
          digits.length >= 4 && digits.length === input.q.replace(/[\s()+-]/g, "").length
            ? digits.replace(/^0/, "")
            : input.q
        const like = (col: unknown) => sql`${col} like '%' || app.normalize_search(${term}) || '%'`
        conditions.push(
          or(
            like(clients.searchText),
            sql`exists (select 1 from ${patients} where ${patients.clientId} = ${clients.id}
                 and ${patients.deletedAt} is null and ${like(patients.searchText)})`,
          )!,
        )
      }
      // Written out: Drizzle leaves select-list columns unqualified ("id" would be the patient's).
      const petCount = sql<number>`(select count(*)::int from app.patients p
        where p.client_id = "clients"."id" and p.deleted_at is null)`
      const rows = await tx
        .select({
          id: clients.id,
          fileNo: clients.fileNo,
          kind: clients.kind,
          firstName: clients.firstName,
          lastName: clients.lastName,
          phoneE164: clients.phoneE164,
          createdAt: clients.createdAt,
          petCount,
        })
        .from(clients)
        .where(and(...conditions))
        .orderBy(desc(clients.id))
        .limit(input.limit)
        .offset((input.page - 1) * input.limit)
      const [count] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(clients)
        .where(and(...conditions))
      const balances = await this.balances(
        tx,
        actor,
        rows.map((r) => r.id),
      )
      const items = rows.map((r) => ({ ...r, balance: balances?.get(r.id) ?? (balances && 0) }))
      return { items, total: count!.n }
    })
  }

  create(actor: ClinicScopedActor, input: ClientInput) {
    return this.db.tx(actor, (tx) => this.insertIn(tx, actor, input))
  }

  /** Shared by create and the new-animal form, inside the caller's transaction. */
  async insertIn(tx: Tx, actor: ClinicScopedActor, input: ClientInput) {
    const now = new Date()
    const fileNo = await tx.execute<{ n: string }>(
      sql`select app.next_counter(${actor.clinicId}::uuid, 'client_file_no') as n`,
    )
    const organization = input.kind === "organization"
    const [c] = await tx
      .insert(clients)
      .values({
        clinicId: actor.clinicId,
        fileNo: Number(fileNo.rows[0]!.n),
        kind: input.kind,
        firstName: input.firstName,
        lastName: organization ? null : input.lastName!,
        phoneE164: normalizePhone(input.phone),
        email: input.email,
        // An organisation has no TC kimlik no.
        ...this.nationalId(organization ? undefined : input.nationalId),
        address: input.address,
        notes: input.notes,
        kvkkConsentAt: input.kvkkConsent ? now : null,
        marketingConsentAt: input.marketingConsent ? now : null,
        createdBy: actor.userId,
      })
      .returning(clientColumns)
      .catch((e: unknown) => {
        if (isUniqueViolation(e, "clients_clinic_id_national_id_hash_key"))
          throw conflict("NATIONAL_ID_EXISTS")
        throw e
      })
    await this.audit.record(tx, actor, {
      action: "client.create",
      entityType: "client",
      entityId: c!.id,
    })
    return c!
  }

  /** The owner with their animals (balances when the role collects money). Audited. */
  get(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const client = await this.row(tx, id)
      const animals = await tx
        .select({
          id: patients.id,
          fileNo: patients.fileNo,
          name: patients.firstName,
          gender: patients.gender,
          birthDate: patients.birthDate,
          species: animalProfiles.species,
          breed: animalProfiles.breed,
          neutered: animalProfiles.neutered,
          deceasedAt: animalProfiles.deceasedAt,
        })
        .from(patients)
        .leftJoin(animalProfiles, eq(animalProfiles.patientId, patients.id))
        .where(and(eq(patients.clientId, id), isNull(patients.deletedAt)))
        .orderBy(asc(patients.createdAt))
      const balances = await this.animalBalances(
        tx,
        actor,
        animals.map((a) => a.id),
      )
      await this.audit.record(tx, actor, {
        action: "client.view",
        entityType: "client",
        entityId: id,
      })
      return {
        ...client,
        animals: animals.map((a) => ({
          ...a,
          balance: balances ? (balances.get(a.id) ?? 0) : null,
        })),
        balance: balances ? [...balances.values()].reduce((s, b) => s + b, 0) : null,
      }
    })
  }

  /** Optimistic locking; name and phone changes are copied to the animals. */
  update(actor: ClinicScopedActor, id: string, input: UpdateClientInput) {
    return this.db.tx(actor, async (tx) => {
      const current = await this.row(tx, id)
      if (current.version !== input.version) throw conflict("VERSION_CONFLICT")
      const { version, kvkkConsent, marketingConsent, nationalId, phone, ...rest } = input
      const kind = input.kind ?? current.kind
      const lastName = kind === "organization" ? null : (input.lastName ?? current.lastName)
      if (kind === "person" && !lastName) throw badRequest("LAST_NAME_REQUIRED")
      const now = new Date()
      const [c] = await tx
        .update(clients)
        .set({
          ...rest,
          lastName,
          ...(phone !== undefined ? { phoneE164: normalizePhone(phone) } : {}),
          ...(nationalId !== undefined || kind === "organization"
            ? this.nationalId(kind === "organization" ? undefined : (nationalId ?? undefined))
            : {}),
          ...(kvkkConsent !== undefined ? { kvkkConsentAt: kvkkConsent ? now : null } : {}),
          ...(marketingConsent !== undefined
            ? { marketingConsentAt: marketingConsent ? now : null }
            : {}),
          version: sql`${clients.version} + 1`,
        })
        .where(and(eq(clients.id, id), eq(clients.version, version)))
        .returning(clientColumns)
        .catch((e: unknown) => {
          if (isUniqueViolation(e, "clients_clinic_id_national_id_hash_key"))
            throw conflict("NATIONAL_ID_EXISTS")
          throw e
        })
      if (!c) throw conflict("VERSION_CONFLICT")
      if (
        c.firstName !== current.firstName ||
        c.lastName !== current.lastName ||
        c.phoneE164 !== current.phoneE164
      )
        await this.patients.syncOwner(tx, id, c)
      await this.audit.record(tx, actor, {
        action: "client.update",
        entityType: "client",
        entityId: id,
        meta: { fields: Object.keys(input).filter((k) => k !== "version") },
      })
      return c
    })
  }

  /** Soft delete; only an owner without (living or departed) animals on record. */
  remove(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      await this.row(tx, id)
      const [animal] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.clientId, id), isNull(patients.deletedAt)))
        .limit(1)
      if (animal) throw conflict("CLIENT_HAS_PATIENTS")
      await tx.update(clients).set({ deletedAt: new Date() }).where(eq(clients.id, id))
      await this.audit.record(tx, actor, {
        action: "client.delete",
        entityType: "client",
        entityId: id,
      })
    })
  }

  /** Every animal's account side by side, with the movements merged by date. */
  account(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      await this.row(tx, id)
      const animals = await tx
        .select({ id: patients.id, name: patients.firstName })
        .from(patients)
        .where(and(eq(patients.clientId, id), isNull(patients.deletedAt)))
        .orderBy(asc(patients.createdAt))
      const accounts: ({ id: string; name: string } & Awaited<
        ReturnType<FinanceService["accountIn"]>
      >)[] = []
      for (const a of animals) accounts.push({ ...a, ...(await this.finance.accountIn(tx, a.id)) })
      const sum = (k: keyof (typeof accounts)[number]["summary"]) =>
        accounts.reduce((s, a) => s + a.summary[k], 0)
      return {
        summary: {
          charged: sum("charged"),
          discount: sum("discount"),
          received: sum("received"),
          refunded: sum("refunded"),
          balance: sum("balance"),
          planned: sum("planned"),
        },
        animals: accounts.map((a) => ({ id: a.id, name: a.name, summary: a.summary })),
        charges: accounts
          .flatMap((a) =>
            a.charges.map((c) => ({ ...c, patient: { id: a.id, firstName: a.name } })),
          )
          .sort((x, y) => +new Date(x.date ?? 0) - +new Date(y.date ?? 0)),
        payments: accounts
          // Payments already name their patient.
          .flatMap((a) => a.payments)
          .sort((x, y) => +new Date(x.paidAt) - +new Date(y.paidAt)),
      }
    })
  }

  /** A live owner in this clinic (RLS), as returned to clients. */
  async row(tx: Tx, id: string) {
    const [c] = await tx
      .select(clientColumns)
      .from(clients)
      .where(and(eq(clients.id, id), alive))
    if (!c) throw notFound()
    return c
  }

  /** Owner id → sum of their animals' balances, or null when the role does not see money. */
  private async balances(tx: Tx, actor: ClinicScopedActor, clientIds: string[]) {
    if (!hasPermission(actor.role, "finance.collect")) return null
    if (!clientIds.length) return new Map<string, number>()
    const animals = await tx
      .select({ id: patients.id, clientId: patients.clientId })
      .from(patients)
      .where(and(inArray(patients.clientId, clientIds), isNull(patients.deletedAt)))
    const byAnimal = await this.animalBalances(
      tx,
      actor,
      animals.map((a) => a.id),
    )
    const out = new Map<string, number>()
    for (const a of animals)
      out.set(a.clientId!, (out.get(a.clientId!) ?? 0) + (byAnimal?.get(a.id) ?? 0))
    return out
  }

  private async animalBalances(tx: Tx, actor: ClinicScopedActor, patientIds: string[]) {
    if (!hasPermission(actor.role, "finance.collect")) return null
    const rows = await this.finance.balancesOf(tx, patientIds)
    return new Map(rows.map((r) => [r.patientId, r.balance]))
  }

  private nationalId(value: string | undefined) {
    if (!value) return { nationalIdEnc: null, nationalIdHash: null }
    return {
      nationalIdEnc: encrypt(this.encKey, value),
      nationalIdHash: hmac(this.lookupKey, value),
    }
  }
}
