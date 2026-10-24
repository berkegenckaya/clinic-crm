import { Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"
import {
  AUDIENCE_PURPOSE,
  AUDIENCE_VERTICALS,
  COMMERCIAL_PURPOSES,
  defaultTemplatesFor,
  hasPermission,
  messageLink,
  REPEAT_AUDIENCES,
  reminderRule,
  reminderState,
  type AudienceRow,
  type ListMessagesInput,
  type MessageAudience,
  type MessageAudienceResult,
  type MessagePurpose,
  type MessageRecord,
  type MessageTemplate,
  type MessageTemplateInput,
  type MessagingStatus,
  type Permission,
  type SendMessagesInput,
  type UpdateMessageInput,
  type UpdateMessageTemplateInput,
  nextOpenDay,
} from "@clinic/contracts"
import { branches, clients, clinics, messages, messageTemplates, patients } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, forbidden, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { addDays, dayStart, lira, localDay, localTime } from "../assistant/time.js"
import { DbService, type Tx } from "../db/db.service.js"
import { FinanceService, today } from "../finance/finance.service.js"
import { openDuesSql } from "../veterinary/open-dues.sql.js"
import { SmsService } from "./sms/sms.service.js"

/** Who may see each list (on top of messages.send). */
const AUDIENCE_PERMISSION: Record<MessageAudience, Permission> = {
  tomorrow: "appointments.read",
  debtors: "finance.collect",
  installments: "finance.collect",
  no_show: "appointments.read",
  recall: "patients.read",
  birthdays: "patients.read",
  vaccines: "clinical.read",
}
/** Without a related record, a patient counts as messaged for this long (days). */
const DEDUPE_DAYS: Record<MessagePurpose, number> = {
  appointment_reminder: 2,
  payment_reminder: 7,
  installment_reminder: 7,
  no_show: 14,
  recall: 60,
  birthday: 30,
  vaccine_due: 14,
  general: 1,
}
/** Recall: last visit at least this long ago, but not older than three years. */
const RECALL_DAYS = 180
const NO_SHOW_DAYS = 14
const BIRTHDAY_DAYS = 7
const INSTALLMENT_DUE_DAYS = 3
/** Vaccines (K-046): listed from N days before the due date (clinic setting) until 60 days late. */
const VACCINE_REMINDER_DAYS = 7
const VACCINE_LATE_DAYS = 60
const MAX_ROWS = 300

type Patient = { id: string; fileNo: number; firstName: string; lastName: string }

const longDate = (day: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long" }).format(
    new Date(`${day}T12:00:00Z`),
  )
const weekday = (day: string) =>
  new Intl.DateTimeFormat("tr-TR", { weekday: "long" }).format(new Date(`${day}T12:00:00Z`))

/**
 * Patient messaging (K-032). Lists who needs a reminder, keeps templates and
 * a log of every message. With the "manual" provider nothing leaves the
 * server: the member opens each prepared message in WhatsApp or the phone
 * (wa.me / sms: link) and marks it sent. A provider can replace `deliver`.
 */
@Injectable()
export class MessagingService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly finance: FinanceService,
    private readonly sms: SmsService,
  ) {}

  status(actor: ClinicScopedActor): Promise<MessagingStatus> {
    return this.db.tx(actor, async (tx) => {
      const sms = await this.sms.active(tx)
      return {
        provider: sms ? sms.provider : "manual",
        channels: ["whatsapp", "sms"],
        sms: { provider: sms?.provider ?? "manual", enabled: !!sms },
      }
    })
  }

  // --- templates --------------------------------------------------------------

  /** The clinic's templates; the defaults are copied in on first use. */
  templates(actor: ClinicScopedActor): Promise<MessageTemplate[]> {
    return this.db.tx(actor, async (tx) => {
      let rows = await this.templateRows(tx)
      const defaults = defaultTemplatesFor(actor.vertical ?? "dental")
      // Vet clinics opened before vaccine reminders (K-046) get that text too.
      const missing = rows.length
        ? defaults.filter(
            (t) => t.purpose === "vaccine_due" && !rows.some((r) => r.purpose === t.purpose),
          )
        : defaults
      if (missing.length) {
        await tx
          .insert(messageTemplates)
          .values(missing.map((t) => ({ ...t, clinicId: actor.clinicId })))
        rows = await this.templateRows(tx)
      }
      return rows
    })
  }

  createTemplate(actor: ClinicScopedActor, input: MessageTemplateInput) {
    return this.db.tx(actor, async (tx) => {
      const [t] = await tx
        .insert(messageTemplates)
        .values({ ...input, clinicId: actor.clinicId })
        .returning({ id: messageTemplates.id })
      await this.audit.record(tx, actor, {
        action: "message_template.create",
        entityType: "message_template",
        entityId: t!.id,
      })
      return (await this.templateRows(tx, t!.id))[0]!
    })
  }

  updateTemplate(actor: ClinicScopedActor, id: string, input: UpdateMessageTemplateInput) {
    return this.db.tx(actor, async (tx) => {
      const [t] = await tx
        .update(messageTemplates)
        .set(input)
        .where(eq(messageTemplates.id, id))
        .returning({ id: messageTemplates.id })
      if (!t) throw notFound()
      await this.audit.record(tx, actor, {
        action: "message_template.update",
        entityType: "message_template",
        entityId: id,
        meta: { fields: Object.keys(input) },
      })
      return (await this.templateRows(tx, id))[0]!
    })
  }

  removeTemplate(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [t] = await tx
        .delete(messageTemplates)
        .where(eq(messageTemplates.id, id))
        .returning({ id: messageTemplates.id })
      if (!t) throw notFound()
      await this.audit.record(tx, actor, {
        action: "message_template.delete",
        entityType: "message_template",
        entityId: id,
      })
    })
  }

  // --- audiences --------------------------------------------------------------

  async audience(
    actor: ClinicScopedActor,
    audience: MessageAudience,
  ): Promise<MessageAudienceResult> {
    if (!hasPermission(actor.role, AUDIENCE_PERMISSION[audience])) throw forbidden()
    const verticals = AUDIENCE_VERTICALS[audience]
    if (verticals && !verticals.includes(actor.vertical ?? "dental")) throw forbidden()
    const purpose = AUDIENCE_PURPOSE[audience]
    const { clinicName, tz, settings } = await this.db.tx(actor, (tx) => this.clinic(tx, actor))
    const base = { klinik: clinicName }
    let rows: Omit<AudienceRow, "lastMessageAt" | "consent" | "reminderCount" | "reminderState">[] =
      []
    let day: string | undefined

    if (audience === "debtors") {
      rows = (await this.finance.debtors(actor)).map((d) => ({
        patient: ref(d.patient),
        phoneE164: d.patient.phoneE164,
        relatedId: null,
        detail: `Borç ${lira(d.balance)}${d.overdue ? ` · ${d.overdue.count} geciken taksit` : ""}`,
        vars: {
          ...base,
          ad: d.patient.firstName,
          soyad: d.patient.lastName,
          tutar: lira(d.balance),
        },
      }))
    } else if (audience === "installments") {
      const until = addDays(today(tz), INSTALLMENT_DUE_DAYS)
      rows = (await this.finance.installments(actor))
        .filter((i) => i.status === "overdue" || i.dueDate <= until)
        .map((i) => ({
          patient: ref(i.patient),
          phoneE164: i.patient.phoneE164,
          relatedId: i.id,
          detail: `${i.seq}. taksit · vade ${longDate(i.dueDate)}${i.status === "overdue" ? " · gecikti" : ""} · ${lira(i.amount - i.paid)}`,
          vars: {
            ...base,
            ad: i.patient.firstName,
            soyad: i.patient.lastName,
            tarih: longDate(i.dueDate),
            tutar: lira(i.amount - i.paid),
          },
        }))
    } else {
      rows = await this.db.tx(actor, async (tx) => {
        if (audience === "tomorrow") day = await this.nextWorkDay(tx, tz)
        return this.patientAudience(tx, audience, tz, base, settings.vaccineReminderDays, day)
      })
    }

    rows = rows.slice(0, MAX_ROWS)
    const commercial = COMMERCIAL_PURPOSES.has(purpose)
    return this.db.tx(actor, async (tx) => {
      const ids = [...new Set(rows.map((r) => r.patient.id))]
      const consent = ids.length
        ? new Map(
            (
              await tx
                .select({ id: patients.id, at: patients.marketingConsentAt })
                .from(patients)
                .where(inArray(patients.id, ids))
            ).map((p) => [p.id, !!p.at]),
          )
        : new Map<string, boolean>()
      const sent = ids.length
        ? (
            await tx.execute<{
              patient_id: string
              related_id: string | null
              at: string
              n: number
            }>(sql`
              select patient_id, related_id, max(created_at) as at, count(*)::int as n
              from app.messages
              where purpose = ${purpose} and status in ('prepared', 'queued', 'sent')
                and patient_id in (${sql.join(
                  ids.map((i) => sql`${i}`),
                  sql`, `,
                )})
                and (related_id is not null
                     or created_at > now() - make_interval(days => ${DEDUPE_DAYS[purpose]}))
              group by patient_id, related_id`)
          ).rows
        : []
      const owners = actor.vertical === "vet" ? await this.owners(tx, ids) : null
      const rule = reminderRule(settings)
      const repeats = REPEAT_AUDIENCES.has(audience)
      return {
        audience,
        ...(day ? { day } : {}),
        purpose,
        commercial,
        rows: rows.map((r) => {
          const owner = owners?.get(r.patient.id)
          // Vet texts speak to the owner about the animal (K-046).
          if (owners)
            r = {
              ...r,
              owner: owner?.name ?? null,
              vars: {
                ...r.vars,
                hayvan: r.patient.firstName,
                ad: owner?.firstName ?? r.vars.ad,
                soyad: owner ? owner.lastName : r.vars.soyad,
              },
            }
          const hit = sent.find(
            (s) =>
              s.patient_id === r.patient.id &&
              (r.relatedId ? s.related_id === r.relatedId : s.related_id === null),
          )
          const lastMessageAt = hit ? new Date(hit.at).toISOString() : null
          const reminderCount = hit?.n ?? 0
          return {
            ...r,
            consent: consent.get(r.patient.id) ?? false,
            lastMessageAt,
            reminderCount,
            reminderState: repeats
              ? reminderState({ count: reminderCount, lastAt: lastMessageAt }, rule)
              : lastMessageAt
                ? "reminded"
                : "pending",
          }
        }),
      }
    })
  }

  // --- messages ---------------------------------------------------------------

  /**
   * Saves the messages. SMS with an enabled provider (K-041) is queued and
   * sent right after the commit; everything else is prepared for manual sending.
   */
  async send(actor: ClinicScopedActor, input: SendMessagesInput): Promise<MessageRecord[]> {
    const { ids, viaProvider } = await this.prepare(actor, input)
    if (viaProvider)
      await this.sms.deliver(
        actor,
        ids,
        COMMERCIAL_PURPOSES.has(input.purpose) ? "commercial" : "info",
      )
    return this.db.tx(actor, (tx) =>
      this.records(
        tx,
        sql`m.id in (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      ),
    )
  }

  private prepare(actor: ClinicScopedActor, input: SendMessagesInput) {
    return this.db.tx(actor, async (tx) => {
      const ids = [...new Set(input.messages.map((m) => m.patientId))]
      const people = await tx
        .select({
          id: patients.id,
          phone: patients.phoneE164,
          consent: patients.marketingConsentAt,
        })
        .from(patients)
        .where(and(inArray(patients.id, ids), isNull(patients.deletedAt)))
      const byId = new Map(people.map((p) => [p.id, p]))
      for (const m of input.messages) {
        const p = byId.get(m.patientId)
        if (!p) throw notFound()
        if (!p.phone) throw badRequest("PATIENT_NO_PHONE")
        if (COMMERCIAL_PURPOSES.has(input.purpose) && !p.consent)
          throw badRequest("NO_MARKETING_CONSENT")
      }
      if (input.templateId) {
        const [t] = await this.templateRows(tx, input.templateId)
        if (!t) throw badRequest("INVALID_TEMPLATE")
      }
      const provider = input.channel === "sms" ? await this.sms.active(tx) : null
      const rows = await tx
        .insert(messages)
        .values(
          input.messages.map((m) => ({
            clinicId: actor.clinicId,
            patientId: m.patientId,
            templateId: input.templateId ?? null,
            purpose: input.purpose,
            channel: input.channel,
            toPhone: byId.get(m.patientId)!.phone!,
            body: m.body,
            provider: provider?.provider ?? "manual",
            status: provider ? ("queued" as const) : ("prepared" as const),
            relatedId: m.relatedId ?? null,
            memberId: actor.membershipId,
            createdBy: actor.userId,
          })),
        )
        .returning({ id: messages.id })
      await this.audit.record(tx, actor, {
        action: "messages.prepare",
        entityType: "message",
        entityId: rows[0]!.id,
        meta: {
          count: rows.length,
          purpose: input.purpose,
          channel: input.channel,
          provider: provider?.provider ?? "manual",
        },
      })
      return { ids: rows.map((r) => r.id), viaProvider: !!provider }
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateMessageInput) {
    return this.db.tx(actor, async (tx) => {
      const [m] = await tx
        .update(messages)
        .set({ status: input.status, sentAt: input.status === "sent" ? new Date() : null })
        .where(eq(messages.id, id))
        .returning({ id: messages.id, patientId: messages.patientId })
      if (!m) throw notFound()
      await this.audit.record(tx, actor, {
        action: "message.update",
        entityType: "message",
        entityId: id,
        patientId: m.patientId,
        meta: { status: input.status },
      })
      return (await this.records(tx, sql`m.id = ${id}`))[0]!
    })
  }

  list(actor: ClinicScopedActor, input: ListMessagesInput): Promise<MessageRecord[]> {
    return this.db.tx(actor, (tx) => {
      const where = [sql`true`]
      if (input.patientId) where.push(sql`m.patient_id = ${input.patientId}`)
      if (input.from) where.push(sql`m.created_at >= ${new Date(input.from)}`)
      if (input.to) where.push(sql`m.created_at < ${new Date(input.to)}`)
      return this.records(tx, sql.join(where, sql` and `), input.limit)
    })
  }

  // --- helpers ----------------------------------------------------------------

  private templateRows(tx: Tx, id?: string) {
    return tx
      .select({
        id: messageTemplates.id,
        purpose: messageTemplates.purpose,
        name: messageTemplates.name,
        channel: messageTemplates.channel,
        body: messageTemplates.body,
        isActive: messageTemplates.isActive,
      })
      .from(messageTemplates)
      .where(id ? eq(messageTemplates.id, id) : sql`true`)
      .orderBy(asc(messageTemplates.purpose), asc(messageTemplates.createdAt))
  }

  private async clinic(tx: Tx, actor: ClinicScopedActor) {
    const [c] = await tx
      .select({ name: clinics.name, tz: clinics.timezone, settings: clinics.settings })
      .from(clinics)
      .where(eq(clinics.id, actor.clinicId))
    return { clinicName: c!.name, tz: c!.tz, settings: c!.settings }
  }

  /** Next day any active branch is open: the "next working day" reminder list (K-053). */
  private async nextWorkDay(tx: Tx, tz: string) {
    const rows = await tx
      .select({ hours: branches.workingHours })
      .from(branches)
      .where(eq(branches.isActive, true))
    return nextOpenDay(
      rows.map((r) => r.hours),
      today(tz),
    )
  }

  /** Owner of each animal; an organisation's name goes to {ad} with an empty {soyad}. */
  private async owners(tx: Tx, patientIds: string[]) {
    if (!patientIds.length)
      return new Map<string, { name: string; firstName: string; lastName: string }>()
    const rows = await tx
      .select({
        patientId: patients.id,
        kind: clients.kind,
        firstName: clients.firstName,
        lastName: clients.lastName,
      })
      .from(patients)
      .innerJoin(
        clients,
        and(eq(clients.clinicId, patients.clinicId), eq(clients.id, patients.clientId)),
      )
      .where(inArray(patients.id, patientIds))
    return new Map(
      rows.map((r) => {
        const lastName = r.kind === "organization" ? "" : (r.lastName ?? "")
        return [
          r.patientId,
          { name: `${r.firstName} ${lastName}`.trim(), firstName: r.firstName, lastName },
        ]
      }),
    )
  }

  /** Lists that come from appointments and patients. */
  private async patientAudience(
    tx: Tx,
    audience: Exclude<MessageAudience, "debtors" | "installments">,
    tz: string,
    base: { klinik: string },
    vaccineReminderDays = VACCINE_REMINDER_DAYS,
    workDay?: string,
  ): Promise<Omit<AudienceRow, "lastMessageAt" | "consent" | "reminderCount" | "reminderState">[]> {
    const day = today(tz)
    const person = (r: Record<string, unknown>) => ({
      patient: {
        id: r.patient_id as string,
        fileNo: Number(r.file_no),
        firstName: r.first_name as string,
        lastName: r.last_name as string,
      },
      phoneE164: (r.phone_e164 as string | null) ?? null,
    })
    const names = (r: Record<string, unknown>) => ({
      ...base,
      ad: r.first_name as string,
      soyad: r.last_name as string,
    })

    if (audience === "tomorrow" || audience === "no_show") {
      const [from, to] =
        audience === "tomorrow"
          ? [dayStart(workDay!, tz), dayStart(addDays(workDay!, 1), tz)]
          : [dayStart(addDays(day, -NO_SHOW_DAYS), tz), dayStart(addDays(day, 1), tz)]
      const r = await tx.execute<Record<string, unknown>>(sql`
        select a.id, a.starts_at, a.patient_id, p.file_no, p.first_name, p.last_name,
               p.phone_e164, u.full_name as doctor
        from app.appointments a
        join app.patients p on p.id = a.patient_id and p.deleted_at is null
        left join app.memberships m on m.id = a.doctor_id
        left join app.users u on u.id = m.user_id
        where a.starts_at >= ${from} and a.starts_at < ${to}
          and ${audience === "tomorrow" ? sql`a.status in ('scheduled', 'arrived')` : sql`a.status = 'no_show'`}
          ${
            audience === "no_show"
              ? sql`and not exists (select 1 from app.appointments b
                    where b.patient_id = a.patient_id and b.starts_at > a.starts_at
                      and b.status in ('scheduled', 'arrived', 'completed'))`
              : sql``
          }
        order by a.starts_at`)
      return r.rows.map((x) => {
        const d = localDay(x.starts_at as string, tz)
        const t = localTime(x.starts_at as string, tz)
        return {
          ...person(x),
          relatedId: x.id as string,
          detail: `${audience === "tomorrow" ? (workDay === addDays(day, 1) ? "Yarın" : weekday(d)) : longDate(d)} ${t}${x.doctor ? ` · ${x.doctor}` : ""}`,
          vars: {
            ...names(x),
            tarih: longDate(d),
            saat: t,
            hekim: (x.doctor as string | null) ?? "",
          },
        }
      })
    }

    if (audience === "vaccines") {
      // Open due dates only: a later dose closes the earlier one (K-046); open package items count (K-050).
      const r = await tx.execute<Record<string, unknown>>(sql`
        select v.id, v.name, v.next_due_on::text as due, (v.next_due_on - ${day}::date)::int as left_days,
               v.patient_id, p.file_no, p.first_name, p.last_name, p.phone_e164
        from ${openDuesSql} v
        join app.patients p on p.id = v.patient_id and p.deleted_at is null
        left join app.animal_profiles a on a.patient_id = p.id
        where a.deceased_at is null
          and v.next_due_on between ${addDays(day, -VACCINE_LATE_DAYS)}::date
                                and ${addDays(day, vaccineReminderDays)}::date
        order by v.next_due_on, p.first_name
        limit ${MAX_ROWS}`)
      return r.rows.map((x) => {
        const left = Number(x.left_days)
        const due = x.due as string
        return {
          ...person(x),
          relatedId: x.id as string,
          detail: `${x.name as string} · ${
            left < 0 ? `${-left} gün gecikti` : left === 0 ? "bugün" : longDate(due)
          }`,
          vars: { ...names(x), tarih: longDate(due), asi: x.name as string },
        }
      })
    }

    if (audience === "recall") {
      const r = await tx.execute<Record<string, unknown>>(sql`
        with last_visit as (
          select patient_id, max(at) as at from (
            select patient_id, starts_at as at from app.appointments where status = 'completed'
            union all
            select tp.patient_id, i.done_at from app.treatment_plan_items i
            join app.treatment_plans tp on tp.id = i.plan_id where i.status = 'done'
          ) v group by patient_id)
        select lv.patient_id, lv.at, p.file_no, p.first_name, p.last_name, p.phone_e164
        from last_visit lv
        join app.patients p on p.id = lv.patient_id and p.deleted_at is null
        where lv.at < now() - make_interval(days => ${RECALL_DAYS})
          and lv.at > now() - interval '3 years'
          and not exists (select 1 from app.appointments a
                          where a.patient_id = lv.patient_id and a.status in ('scheduled', 'arrived')
                            and a.starts_at > now())
        order by lv.at
        limit ${MAX_ROWS}`)
      return r.rows.map((x) => ({
        ...person(x),
        relatedId: null,
        detail: `Son ziyaret ${longDate(localDay(x.at as string, tz))}`,
        vars: names(x),
      }))
    }

    // Birthdays in the next week (Feb 29 counts on Feb 28 in other years).
    const days = Array.from({ length: BIRTHDAY_DAYS + 1 }, (_, i) => addDays(day, i).slice(5))
    const r = await tx.execute<Record<string, unknown>>(sql`
      select p.id as patient_id, to_char(p.birth_date, 'MM-DD') as md, p.file_no, p.first_name, p.last_name, p.phone_e164
      from app.patients p
      where p.deleted_at is null and p.birth_date is not null
        and to_char(p.birth_date, 'MM-DD') in (${sql.join(
          [...days, ...(days.includes("02-28") ? ["02-29"] : [])].map((d) => sql`${d}`),
          sql`, `,
        )})`)
    return r.rows
      .map((x) => {
        const md = x.md as string
        const at = days.indexOf(md === "02-29" && !days.includes(md) ? "02-28" : md)
        return { x, at }
      })
      .sort((a, b) => a.at - b.at)
      .map(({ x, at }) => ({
        ...person(x),
        relatedId: null,
        detail: at === 0 ? "Bugün doğum günü" : `${longDate(addDays(day, at))} doğum günü`,
        vars: { ...names(x), tarih: longDate(addDays(day, at)) },
      }))
  }

  private async records(tx: Tx, where: ReturnType<typeof sql>, limit = 300) {
    const r = await tx.execute<Record<string, unknown>>(sql`
      select m.*, p.file_no, p.first_name, p.last_name, u.full_name as member_name
      from app.messages m
      join app.patients p on p.id = m.patient_id
      left join app.memberships ms on ms.id = m.member_id
      left join app.users u on u.id = ms.user_id
      where ${where}
      order by m.created_at desc
      limit ${limit}`)
    return r.rows.map((m): MessageRecord => {
      const status = m.status as MessageRecord["status"]
      const channel = m.channel as MessageRecord["channel"]
      return {
        id: m.id as string,
        patient: {
          id: m.patient_id as string,
          fileNo: Number(m.file_no),
          firstName: m.first_name as string,
          lastName: m.last_name as string,
        },
        purpose: m.purpose as MessagePurpose,
        channel,
        toPhone: m.to_phone as string,
        body: m.body as string,
        provider: m.provider as string,
        status,
        error: (m.error as string | null) ?? null,
        relatedId: (m.related_id as string | null) ?? null,
        sentAt: m.sent_at ? new Date(m.sent_at as string).toISOString() : null,
        memberName: (m.member_name as string | null) ?? null,
        createdAt: new Date(m.created_at as string).toISOString(),
        link:
          m.provider === "manual" && status !== "cancelled"
            ? messageLink(channel, m.to_phone as string, m.body as string)
            : null,
      }
    })
  }
}

const ref = (p: Patient): Patient => ({
  id: p.id,
  fileNo: p.fileNo,
  firstName: p.firstName,
  lastName: p.lastName,
})
