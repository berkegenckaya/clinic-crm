import { Injectable } from "@nestjs/common"
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm"
import {
  addCalendarDays,
  DEFAULT_VACCINE_TYPES,
  nextDueDate,
  suggestDose,
  type DueVaccination,
  type DueVaccinations,
  type ListDueVaccinationsInput,
  type Species,
  type UpdateVaccinationInput,
  type UpdateVaccineTypeInput,
  type Vaccination,
  type VaccinationInput,
  type VaccineType,
  type VaccineTypeInput,
} from "@clinic/contracts"
import {
  clinics,
  memberships,
  patients,
  treatmentCatalog,
  treatmentPlanItems,
  users,
  vaccinations,
  vaccineTypes,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { AuditService } from "../audit/audit.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { today } from "../finance/finance.service.js"

const typeColumns = {
  id: vaccineTypes.id,
  name: vaccineTypes.name,
  species: vaccineTypes.species,
  seriesDoses: vaccineTypes.seriesDoses,
  seriesIntervalDays: vaccineTypes.seriesIntervalDays,
  boosterDays: vaccineTypes.boosterDays,
  catalogId: vaccineTypes.catalogId,
  price: treatmentCatalog.price,
  isActive: vaccineTypes.isActive,
  sortOrder: vaccineTypes.sortOrder,
}

const longDate = (day: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long" }).format(
    new Date(`${day}T12:00:00Z`),
  )

/** Past due dates stay on the list this long; older ones count as dropped. */
const OVERDUE_DAYS = 365
const WEEK = 7
const MONTH = 30

type Row = typeof vaccinations.$inferSelect

/** A single shot has no dose number; a series dose fits the series. */
const validDose = (dose: number | null, seriesDoses: number) =>
  dose === null || (seriesDoses > 1 && dose <= seriesDoses)

const invalidDoctor = (e: unknown) => {
  if (isForeignKeyViolation(e, "vaccinations_doctor_fk")) throw badRequest("INVALID_DOCTOR")
  throw e
}

/**
 * Veterinary vaccinations (K-046). A vaccine type carries the schedule (first
 * series, then boosters); each shot stores its own next due date, and only the
 * latest shot of a vaccine keeps reminding.
 */
@Injectable()
export class VaccinationsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly clinical: ClinicalService,
  ) {}

  // --- vaccine types ------------------------------------------------------------

  /** The clinic's vaccines; the defaults are copied in on first use. */
  types(actor: ClinicScopedActor, includeInactive = false): Promise<VaccineType[]> {
    return this.db.tx(actor, async (tx) => {
      const [any] = await tx.select({ id: vaccineTypes.id }).from(vaccineTypes).limit(1)
      if (!any) await this.seed(tx, actor.clinicId)
      return this.typeRows(tx, includeInactive ? undefined : eq(vaccineTypes.isActive, true))
    })
  }

  createType(actor: ClinicScopedActor, input: VaccineTypeInput) {
    return this.db.tx(actor, async (tx) => {
      const [last] = await tx
        .select({ max: sql<number>`coalesce(max(${vaccineTypes.sortOrder}), 0)::int` })
        .from(vaccineTypes)
      const [t] = await tx
        .insert(vaccineTypes)
        .values({ ...this.typeValues(input), clinicId: actor.clinicId, sortOrder: last!.max + 10 })
        .returning({ id: vaccineTypes.id })
        .catch(invalidCatalog)
      await this.audit.record(tx, actor, {
        action: "vaccine_type.create",
        entityType: "vaccine_type",
        entityId: t!.id,
      })
      return (await this.typeRows(tx, eq(vaccineTypes.id, t!.id)))[0]!
    })
  }

  updateType(actor: ClinicScopedActor, id: string, input: UpdateVaccineTypeInput) {
    return this.db.tx(actor, async (tx) => {
      const [current] = await tx.select().from(vaccineTypes).where(eq(vaccineTypes.id, id))
      if (!current) throw notFound()
      const values = this.typeValues({ ...current, ...input })
      if (values.seriesDoses > 1 && !values.seriesIntervalDays)
        throw badRequest("SERIES_INTERVAL_REQUIRED")
      await tx.update(vaccineTypes).set(values).where(eq(vaccineTypes.id, id)).catch(invalidCatalog)
      await this.audit.record(tx, actor, {
        action: "vaccine_type.update",
        entityType: "vaccine_type",
        entityId: id,
        meta: { fields: Object.keys(input) },
      })
      return (await this.typeRows(tx, eq(vaccineTypes.id, id)))[0]!
    })
  }

  /** Types already given to an animal cannot be deleted, only deactivated. */
  async removeType(actor: ClinicScopedActor, id: string) {
    try {
      await this.db.tx(actor, async (tx) => {
        const [t] = await tx
          .delete(vaccineTypes)
          .where(eq(vaccineTypes.id, id))
          .returning({ id: vaccineTypes.id })
        if (!t) throw notFound()
        await this.audit.record(tx, actor, {
          action: "vaccine_type.delete",
          entityType: "vaccine_type",
          entityId: id,
        })
      })
    } catch (e) {
      if (isForeignKeyViolation(e, "vaccinations_type_fk")) throw conflict("VACCINE_TYPE_IN_USE")
      throw e
    }
  }

  // --- vaccinations -------------------------------------------------------------

  list(actor: ClinicScopedActor, patientId: string): Promise<Vaccination[]> {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      return this.rows(tx, eq(vaccinations.patientId, patientId))
    })
  }

  /**
   * Records a shot. Dose and next date default from the type and the
   * animal's previous shot; with `charge` the type's service is added as
   * performed, in the same transaction.
   */
  create(actor: ClinicScopedActor, patientId: string, input: VaccinationInput) {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      const day = today(await this.timeZone(tx, actor))
      const givenOn = input.givenOn ?? day
      if (givenOn > day) throw badRequest("INVALID_DATE")

      let type: typeof vaccineTypes.$inferSelect | undefined
      if (input.vaccineTypeId) {
        ;[type] = await tx
          .select()
          .from(vaccineTypes)
          .where(and(eq(vaccineTypes.id, input.vaccineTypeId), eq(vaccineTypes.isActive, true)))
        if (!type) throw badRequest("INVALID_VACCINE_TYPE")
      }
      const name = type?.name ?? input.name!
      const seriesDoses = type?.seriesDoses ?? 1
      const [previous] = await tx
        .select({ dose: vaccinations.dose })
        .from(vaccinations)
        .where(this.sameVaccine(patientId, type?.id ?? null, name))
        .orderBy(desc(vaccinations.givenOn), desc(vaccinations.id))
        .limit(1)
      const dose =
        input.dose !== undefined ? input.dose : suggestDose({ seriesDoses }, previous ?? null)
      if (!validDose(dose, seriesDoses)) throw badRequest("INVALID_DOSE")
      const nextDueOn =
        input.nextDueOn !== undefined
          ? input.nextDueOn
          : type
            ? nextDueDate(type, dose, givenOn)
            : null
      if (nextDueOn !== null && nextDueOn <= givenOn) throw badRequest("INVALID_DATE")
      const doctorId = input.doctorId ?? actor.membershipId

      const item =
        input.charge && type?.catalogId
          ? await this.clinical.addServiceIn(tx, actor, patientId, {
              catalogId: type.catalogId,
              doctorId,
            })
          : null
      const [v] = await tx
        .insert(vaccinations)
        .values({
          clinicId: actor.clinicId,
          patientId,
          vaccineTypeId: type?.id ?? null,
          name,
          dose,
          seriesDoses,
          givenOn,
          nextDueOn,
          lotNo: input.lotNo || null,
          manufacturer: input.manufacturer || null,
          notes: input.notes || null,
          doctorId,
          planItemId: item?.id ?? null,
          createdBy: actor.userId,
        })
        .returning()
        .catch(invalidDoctor)
      await this.settle(tx, v!)
      await this.audit.record(tx, actor, {
        action: "vaccination.create",
        entityType: "vaccination",
        entityId: v!.id,
        patientId,
        meta: { charged: !!item },
      })
      return (await this.rows(tx, eq(vaccinations.id, v!.id)))[0]!
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateVaccinationInput) {
    return this.db.tx(actor, async (tx) => {
      const current = await this.row(tx, id)
      const givenOn = input.givenOn ?? current.givenOn
      const nextDueOn = input.nextDueOn !== undefined ? input.nextDueOn : current.nextDueOn
      const dose = input.dose !== undefined ? input.dose : current.dose
      if (givenOn > today(await this.timeZone(tx, actor))) throw badRequest("INVALID_DATE")
      if (nextDueOn !== null && nextDueOn <= givenOn) throw badRequest("INVALID_DATE")
      if (!validDose(dose, current.seriesDoses)) throw badRequest("INVALID_DOSE")
      const [v] = await tx
        .update(vaccinations)
        .set({
          givenOn,
          nextDueOn,
          dose,
          lotNo: input.lotNo === undefined ? undefined : input.lotNo || null,
          manufacturer: input.manufacturer === undefined ? undefined : input.manufacturer || null,
          notes: input.notes === undefined ? undefined : input.notes || null,
          doctorId: input.doctorId,
        })
        .where(eq(vaccinations.id, id))
        .returning()
        .catch(invalidDoctor)
      if (input.givenOn) await this.settle(tx, v!)
      await this.audit.record(tx, actor, {
        action: "vaccination.update",
        entityType: "vaccination",
        entityId: id,
        patientId: current.patientId,
        meta: { fields: Object.keys(input) },
      })
      return (await this.rows(tx, eq(vaccinations.id, id)))[0]!
    })
  }

  /** A shot recorded by mistake: its charge is cancelled and the previous dose reminds again. */
  remove(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const v = await this.row(tx, id)
      if (v.planItemId) {
        const [item] = await tx
          .select({ status: treatmentPlanItems.status })
          .from(treatmentPlanItems)
          .where(eq(treatmentPlanItems.id, v.planItemId))
        if (item?.status === "done")
          await this.clinical.updateItemIn(tx, actor, v.planItemId, { status: "cancelled" })
      }
      await tx.delete(vaccinations).where(eq(vaccinations.id, id))
      await this.settle(tx, v)
      await this.audit.record(tx, actor, {
        action: "vaccination.delete",
        entityType: "vaccination",
        entityId: id,
        patientId: v.patientId,
        meta: { cancelledCharge: !!v.planItemId },
      })
    })
  }

  /**
   * Open due dates by window, soonest first. Deceased animals and deleted
   * patients drop out; the doctor scope (K-037) applies through RLS.
   */
  due(actor: ClinicScopedActor, input: ListDueVaccinationsInput): Promise<DueVaccinations> {
    return this.db.tx(actor, async (tx) => {
      const [clinic] = await tx
        .select({ name: clinics.name, tz: clinics.timezone })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId))
      const day = today(clinic!.tz)
      const ranges = {
        overdue: [addCalendarDays(day, -OVERDUE_DAYS), addCalendarDays(day, -1)],
        week: [day, addCalendarDays(day, WEEK)],
        month: [day, addCalendarDays(day, MONTH)],
        all: [addCalendarDays(day, -OVERDUE_DAYS), addCalendarDays(day, MONTH)],
      } as const
      const filters: SQL[] = [
        sql`v.next_due_on is not null and v.superseded_by is null`,
        sql`p.deleted_at is null and a.deceased_at is null`,
      ]
      if (input.species) filters.push(sql`a.species = ${input.species}`)
      if (input.q)
        filters.push(sql`(p.search_text like '%' || app.normalize_search(${input.q}) || '%'
          or c.search_text like '%' || app.normalize_search(${input.q}) || '%')`)
      const from = sql`app.vaccinations v
        join app.patients p on p.id = v.patient_id
        left join app.animal_profiles a on a.patient_id = p.id
        left join app.clients c on c.id = p.client_id and c.deleted_at is null`
      const base = sql.join(filters, sql` and `)
      const between = ([a, b]: readonly [string, string]) =>
        sql`v.next_due_on between ${a}::date and ${b}::date`
      const range = ranges[input.window]

      const counts = await tx.execute<{ overdue: number; week: number; month: number }>(sql`
        select count(*) filter (where ${between(ranges.overdue)})::int as overdue,
               count(*) filter (where ${between(ranges.week)})::int as week,
               count(*) filter (where ${between(ranges.month)})::int as month
        from ${from} where ${base}`)
      const rows = await tx.execute<Record<string, unknown>>(sql`
        select v.id, v.name, v.next_due_on::text as next_due_on,
               (v.next_due_on - ${day}::date)::int as days_left,
               p.id as patient_id, p.file_no, p.first_name, a.species,
               c.id as client_id, c.kind, c.first_name as owner_first, c.last_name as owner_last,
               c.phone_e164,
               (select min(ap.starts_at) from app.appointments ap
                 where ap.patient_id = p.id and ap.status = 'scheduled'
                   and ap.starts_at >= now()) as next_appointment_at,
               (select max(m.created_at) from app.messages m
                 where m.related_id = v.id and m.purpose = 'vaccine_due'
                   and m.status in ('prepared', 'queued', 'sent')) as last_message_at,
               count(*) over () as total
        from ${from}
        where ${base} and ${between(range)}
        order by v.next_due_on, p.first_name, v.id
        limit ${input.limit} offset ${(input.page - 1) * input.limit}`)
      const c = counts.rows[0]!
      return {
        rows: rows.rows.map((r): DueVaccination => {
          // An organisation's name fills {ad}; it has no surname.
          const ownerFirst = (r.owner_first as string | null) ?? ""
          const ownerLast = r.kind === "organization" ? "" : ((r.owner_last as string | null) ?? "")
          return {
            id: r.id as string,
            name: r.name as string,
            nextDueOn: r.next_due_on as string,
            daysLeft: Number(r.days_left),
            patient: {
              id: r.patient_id as string,
              fileNo: Number(r.file_no),
              name: r.first_name as string,
              species: (r.species as Species | null) ?? null,
            },
            owner: r.client_id
              ? {
                  id: r.client_id as string,
                  name: `${ownerFirst} ${ownerLast}`.trim(),
                  phoneE164: (r.phone_e164 as string | null) ?? null,
                }
              : null,
            nextAppointmentAt: r.next_appointment_at
              ? new Date(r.next_appointment_at as string).toISOString()
              : null,
            vars: {
              ad: ownerFirst,
              soyad: ownerLast,
              hayvan: r.first_name as string,
              asi: r.name as string,
              tarih: longDate(r.next_due_on as string),
              klinik: clinic!.name,
            },
            lastMessageAt: r.last_message_at
              ? new Date(r.last_message_at as string).toISOString()
              : null,
          }
        }),
        total: Number(rows.rows[0]?.total ?? 0),
        counts: { overdue: c.overdue, week: c.week, month: c.month },
      }
    })
  }

  // --- helpers ------------------------------------------------------------------

  private async seed(tx: Tx, clinicId: string) {
    const catalog = await tx
      .select({ id: treatmentCatalog.id, name: treatmentCatalog.name })
      .from(treatmentCatalog)
      .where(
        inArray(
          treatmentCatalog.name,
          DEFAULT_VACCINE_TYPES.map((t) => t.catalogName),
        ),
      )
    await tx.insert(vaccineTypes).values(
      DEFAULT_VACCINE_TYPES.map(({ catalogName, ...t }, i) => ({
        ...t,
        clinicId,
        catalogId: catalog.find((c) => c.name === catalogName)?.id ?? null,
        sortOrder: (i + 1) * 10,
      })),
    )
  }

  private typeRows(tx: Tx, where?: SQL) {
    return tx
      .select(typeColumns)
      .from(vaccineTypes)
      .leftJoin(
        treatmentCatalog,
        and(
          eq(treatmentCatalog.clinicId, vaccineTypes.clinicId),
          eq(treatmentCatalog.id, vaccineTypes.catalogId),
        ),
      )
      .where(where)
      .orderBy(asc(vaccineTypes.sortOrder), asc(vaccineTypes.name))
  }

  /** A single shot needs no series interval; one is kept only for a series. */
  private typeValues(v: {
    name: string
    species: Species[]
    seriesDoses: number
    seriesIntervalDays: number | null
    boosterDays: number | null
    catalogId: string | null
    isActive: boolean
  }) {
    return {
      name: v.name,
      species: v.species,
      seriesDoses: v.seriesDoses,
      seriesIntervalDays: v.seriesDoses > 1 ? v.seriesIntervalDays : null,
      boosterDays: v.boosterDays,
      catalogId: v.catalogId,
      isActive: v.isActive,
    }
  }

  private async rows(tx: Tx, where: SQL): Promise<Vaccination[]> {
    const rows = await tx
      .select({
        id: vaccinations.id,
        patientId: vaccinations.patientId,
        vaccineTypeId: vaccinations.vaccineTypeId,
        name: vaccinations.name,
        dose: vaccinations.dose,
        seriesDoses: vaccinations.seriesDoses,
        givenOn: vaccinations.givenOn,
        nextDueOn: vaccinations.nextDueOn,
        supersededBy: vaccinations.supersededBy,
        lotNo: vaccinations.lotNo,
        manufacturer: vaccinations.manufacturer,
        notes: vaccinations.notes,
        doctorId: vaccinations.doctorId,
        doctorName: users.fullName,
        planItemId: vaccinations.planItemId,
        createdAt: vaccinations.createdAt,
      })
      .from(vaccinations)
      .leftJoin(
        memberships,
        and(
          eq(memberships.clinicId, vaccinations.clinicId),
          eq(memberships.id, vaccinations.doctorId),
        ),
      )
      .leftJoin(users, eq(users.id, memberships.userId))
      .where(where)
      .orderBy(desc(vaccinations.givenOn), desc(vaccinations.id))
    return rows.map(({ supersededBy, createdAt, ...r }) => ({
      ...r,
      superseded: !!supersededBy,
      createdAt: createdAt.toISOString(),
    }))
  }

  private async row(tx: Tx, id: string): Promise<Row> {
    const [v] = await tx.select().from(vaccinations).where(eq(vaccinations.id, id))
    if (!v) throw notFound()
    return v
  }

  private async patient(tx: Tx, id: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }

  private sameVaccine(patientId: string, typeId: string | null, name: string) {
    return and(
      eq(vaccinations.patientId, patientId),
      typeId
        ? eq(vaccinations.vaccineTypeId, typeId)
        : and(isNull(vaccinations.vaccineTypeId), eq(vaccinations.name, name)),
    )
  }

  /**
   * Only the latest shot of a vaccine keeps its due date open (K-046: the
   * earlier ones close automatically). Run after any change to the group.
   */
  private async settle(tx: Tx, v: Pick<Row, "patientId" | "vaccineTypeId" | "name">) {
    const group = this.sameVaccine(v.patientId, v.vaccineTypeId, v.name)
    const [latest] = await tx
      .select({ id: vaccinations.id })
      .from(vaccinations)
      .where(group)
      .orderBy(desc(vaccinations.givenOn), desc(vaccinations.id))
      .limit(1)
    if (!latest) return
    await tx
      .update(vaccinations)
      .set({
        supersededBy: sql`case when ${vaccinations.id} = ${latest.id} then null
          else ${latest.id}::uuid end`,
      })
      .where(
        and(
          group,
          sql`${vaccinations.supersededBy} is distinct from (case when ${vaccinations.id} = ${latest.id}
            then null else ${latest.id}::uuid end)`,
        ),
      )
  }

  private async timeZone(tx: Tx, actor: ClinicScopedActor) {
    const [c] = await tx
      .select({ tz: clinics.timezone })
      .from(clinics)
      .where(eq(clinics.id, actor.clinicId))
    return c!.tz
  }
}

const invalidCatalog = (e: unknown) => {
  if (isForeignKeyViolation(e, "vaccine_types_catalog_fk")) throw badRequest("INVALID_CATALOG_ITEM")
  throw e
}
