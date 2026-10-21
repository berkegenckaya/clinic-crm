import { Injectable } from "@nestjs/common"
import {
  aliasedTable,
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  sql,
  type SQL,
} from "drizzle-orm"
import type {
  CancelPaymentInput,
  CommissionInput,
  ExpenseInput,
  FinancePeriodInput,
  InstallmentPlanInput,
  ListExpensesInput,
  ListPaymentsInput,
  PaymentInput,
  UpdateExpenseInput,
} from "@clinic/contracts"
import {
  branches,
  doctorProfiles,
  expenses,
  installmentPlans,
  installments,
  memberships,
  patients,
  payments,
  treatmentPlanItems,
  treatmentPlans,
  users,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"

/** Roles whose work earns a commission (same as the treating roles, K-020). */
const TREATING_ROLES = ["owner", "admin", "doctor"]

const collector = aliasedTable(memberships, "collector")
const collectorUser = aliasedTable(users, "collector_user")

/** Signed amount of a payment row: refunds count against what was paid. */
const signed = sql<number>`case when ${payments.kind} = 'refund' then -${payments.amount} else ${payments.amount} end`
/** What the patient owes for a line: price minus discount. */
const net = sql<number>`${treatmentPlanItems.price} - ${treatmentPlanItems.discount}`

const paymentColumns = {
  id: payments.id,
  patientId: payments.patientId,
  planId: payments.planId,
  planName: treatmentPlans.name,
  kind: payments.kind,
  method: payments.method,
  amount: payments.amount,
  currency: payments.currency,
  paidAt: payments.paidAt,
  receiptNo: payments.receiptNo,
  notes: payments.notes,
  collectedByName: collectorUser.fullName,
  cancelledAt: payments.cancelledAt,
  cancelReason: payments.cancelReason,
  createdAt: payments.createdAt,
  patient: {
    id: patients.id,
    fileNo: patients.fileNo,
    firstName: patients.firstName,
    lastName: patients.lastName,
  },
}

const expenseColumns = {
  id: expenses.id,
  branchId: expenses.branchId,
  category: expenses.category,
  description: expenses.description,
  amount: expenses.amount,
  currency: expenses.currency,
  method: expenses.method,
  spentOn: expenses.spentOn,
  createdAt: expenses.createdAt,
}

type InstallmentRow = { id: string; seq: number; dueDate: string; amount: number }
export type InstallmentStatus = "paid" | "partial" | "overdue" | "due"

/** Today in the clinic's calendar, as YYYY-MM-DD (due dates are plain dates). */
export const today = (timeZone = "Europe/Istanbul") =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date())

/**
 * Applies the money paid since the schedule started to its instalments in due
 * order (K-024): each one is paid, partly paid, overdue or still due.
 */
export function scheduleStatus<T extends InstallmentRow>(rows: T[], paid: number, on = today()) {
  let left = Math.max(0, paid)
  return rows.map((r) => {
    const covered = Math.min(r.amount, left)
    left -= covered
    const status: InstallmentStatus =
      covered === r.amount ? "paid" : r.dueDate < on ? "overdue" : covered > 0 ? "partial" : "due"
    return { ...r, paid: covered, status }
  })
}

/** Equal instalments, the rounding remainder on the last one. */
export function splitInstallments(input: InstallmentPlanInput) {
  const base = Math.floor(input.total / input.count)
  const [y, m, d] = input.firstDueDate.split("-").map(Number) as [number, number, number]
  return Array.from({ length: input.count }, (_, k) => {
    // Day 31 in a short month falls back to the month's last day.
    const month = m - 1 + k * input.intervalMonths
    const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate()
    const due = new Date(Date.UTC(y, month, Math.min(d, last)))
    return {
      seq: k + 1,
      dueDate: due.toISOString().slice(0, 10),
      amount: k === input.count - 1 ? input.total - base * (input.count - 1) : base,
    }
  })
}

/**
 * Patient accounts, payments, instalment schedules, expenses and doctor
 * commissions (K-024). A patient owes the net price of performed treatments;
 * payments go to the patient's balance and are cancelled, never deleted.
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  // --- patient account ------------------------------------------------------

  account(actor: ClinicScopedActor, patientId: string) {
    return this.db.tx(actor, (tx) => this.accountIn(tx, patientId))
  }

  /** One patient's account inside the caller's transaction (also an owner's animals, K-045). */
  async accountIn(tx: Tx, patientId: string) {
    {
      await this.assertPatient(tx, patientId)
      const charges = await tx
        .select({
          id: treatmentPlanItems.id,
          date: treatmentPlanItems.doneAt,
          name: treatmentPlanItems.name,
          tooth: treatmentPlanItems.tooth,
          surfaces: treatmentPlanItems.surfaces,
          jaw: treatmentPlanItems.jaw,
          price: treatmentPlanItems.price,
          discount: treatmentPlanItems.discount,
          planId: treatmentPlans.id,
          planName: treatmentPlans.name,
        })
        .from(treatmentPlanItems)
        .innerJoin(treatmentPlans, this.itemPlanJoin())
        .where(and(eq(treatmentPlans.patientId, patientId), eq(treatmentPlanItems.status, "done")))
        .orderBy(asc(treatmentPlanItems.doneAt))
      const [planned] = await tx
        .select({ total: sql<string>`coalesce(sum(${net}), 0)` })
        .from(treatmentPlanItems)
        .innerJoin(treatmentPlans, this.itemPlanJoin())
        .where(
          and(
            eq(treatmentPlans.patientId, patientId),
            eq(treatmentPlans.status, "approved"),
            eq(treatmentPlanItems.status, "planned"),
          ),
        )
      const pays = await this.payments(tx)
        .where(eq(payments.patientId, patientId))
        .orderBy(asc(payments.paidAt))
      const plans = await tx
        .select({ id: treatmentPlans.id, name: treatmentPlans.name })
        .from(treatmentPlans)
        .where(and(eq(treatmentPlans.patientId, patientId), eq(treatmentPlans.status, "approved")))
        .orderBy(asc(treatmentPlans.createdAt))

      const charged = charges.reduce((s, c) => s + c.price - c.discount, 0)
      const live = pays.filter((p) => !p.cancelledAt)
      const received = live.filter((p) => p.kind === "payment").reduce((s, p) => s + p.amount, 0)
      const refunded = live.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0)
      return {
        summary: {
          charged,
          discount: charges.reduce((s, c) => s + c.discount, 0),
          received,
          refunded,
          /** Positive: the patient owes; negative: money in advance. */
          balance: charged - received + refunded,
          planned: Number(planned!.total),
        },
        charges,
        payments: pays,
        plans,
        installmentPlan: await this.activeSchedule(tx, patientId),
      }
    }
  }

  createPayment(actor: ClinicScopedActor, patientId: string, input: PaymentInput) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      if (input.planId) {
        const [p] = await tx
          .select({ id: treatmentPlans.id })
          .from(treatmentPlans)
          .where(and(eq(treatmentPlans.id, input.planId), eq(treatmentPlans.patientId, patientId)))
        if (!p) throw badRequest("INVALID_PLAN")
      }
      if (input.branchId) await this.assertBranch(tx, input.branchId)
      if (input.paidAt && Date.parse(input.paidAt) > Date.now() + 5 * 60_000)
        throw badRequest("FUTURE_DATE")
      const no = await tx.execute<{ n: string }>(
        sql`select app.next_counter(${actor.clinicId}::uuid, 'receipt_no') as n`,
      )
      const [row] = await tx
        .insert(payments)
        .values({
          clinicId: actor.clinicId,
          patientId,
          branchId: input.branchId ?? null,
          planId: input.planId ?? null,
          kind: input.kind,
          method: input.method,
          amount: input.amount,
          paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
          receiptNo: Number(no.rows[0]!.n),
          notes: input.notes || null,
          collectedBy: actor.membershipId,
          createdBy: actor.userId,
        })
        .returning({ id: payments.id })
      await this.audit.record(tx, actor, {
        action: input.kind === "refund" ? "payment.refund" : "payment.create",
        entityType: "payment",
        entityId: row!.id,
        patientId,
        meta: { method: input.method },
      })
      return this.payment(tx, row!.id)
    })
  }

  cancelPayment(actor: ClinicScopedActor, id: string, input: CancelPaymentInput) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx
        .update(payments)
        .set({
          cancelledAt: new Date(),
          cancelledBy: actor.membershipId,
          cancelReason: input.reason,
        })
        .where(and(eq(payments.id, id), isNull(payments.cancelledAt)))
        .returning({ patientId: payments.patientId })
      if (!p) {
        const [exists] = await tx
          .select({ id: payments.id })
          .from(payments)
          .where(eq(payments.id, id))
        throw exists ? conflict("PAYMENT_CANCELLED") : notFound()
      }
      await this.audit.record(tx, actor, {
        action: "payment.cancel",
        entityType: "payment",
        entityId: id,
        patientId: p.patientId,
      })
      return this.payment(tx, id)
    })
  }

  listPayments(actor: ClinicScopedActor, input: ListPaymentsInput) {
    return this.db.tx(actor, (tx) =>
      this.payments(tx)
        .where(
          and(
            gte(payments.paidAt, new Date(input.from)),
            lt(payments.paidAt, new Date(input.to)),
            input.method ? eq(payments.method, input.method) : undefined,
            input.includeCancelled ? undefined : isNull(payments.cancelledAt),
          ),
        )
        .orderBy(desc(payments.paidAt))
        .limit(input.limit),
    )
  }

  // --- clinic views ---------------------------------------------------------

  /** Money in and out for a period, plus what patients owe right now. */
  summary(actor: ClinicScopedActor, input: FinancePeriodInput) {
    const from = new Date(input.from)
    const to = new Date(input.to)
    return this.db.tx(actor, async (tx) => {
      const byMethod = await tx
        .select({
          method: payments.method,
          kind: payments.kind,
          count: sql<number>`count(*)::int`,
          total: sql<string>`sum(${payments.amount})`,
        })
        .from(payments)
        .where(
          and(isNull(payments.cancelledAt), gte(payments.paidAt, from), lt(payments.paidAt, to)),
        )
        .groupBy(payments.method, payments.kind)
      const byCategory = await tx
        .select({
          category: expenses.category,
          count: sql<number>`count(*)::int`,
          total: sql<string>`sum(${expenses.amount})`,
        })
        .from(expenses)
        .where(and(gte(expenses.spentOn, day(from)), lt(expenses.spentOn, day(to))))
        .groupBy(expenses.category)
      const [charged] = await tx
        .select({
          total: sql<string>`coalesce(sum(${net}), 0)`,
          count: sql<number>`count(*)::int`,
        })
        .from(treatmentPlanItems)
        .where(
          and(
            eq(treatmentPlanItems.status, "done"),
            gte(treatmentPlanItems.doneAt, from),
            lt(treatmentPlanItems.doneAt, to),
          ),
        )
      const balances = await this.balances(tx)
      const methods = byMethod.map((r) => ({ ...r, total: Number(r.total) }))
      const sum = (kind: string) =>
        methods.filter((r) => r.kind === kind).reduce((s, r) => s + r.total, 0)
      const categories = byCategory.map((r) => ({ ...r, total: Number(r.total) }))
      const expenseTotal = categories.reduce((s, r) => s + r.total, 0)
      return {
        received: sum("payment"),
        refunded: sum("refund"),
        net: sum("payment") - sum("refund"),
        byMethod: methods,
        expenses: expenseTotal,
        byCategory: categories,
        charged: Number(charged!.total),
        doneCount: charged!.count,
        receivable: balances.filter((b) => b.balance > 0).reduce((s, b) => s + b.balance, 0),
        debtorCount: balances.filter((b) => b.balance > 0).length,
        advance: -balances.filter((b) => b.balance < 0).reduce((s, b) => s + b.balance, 0),
      }
    })
  }

  /** Patients who owe money, with the age of the oldest unpaid treatment. */
  debtors(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const rows = (await this.balances(tx)).filter((b) => b.balance > 0)
      if (!rows.length) return []
      const overdue = await this.overdueByPatient(tx)
      const people = await tx
        .select({
          id: patients.id,
          fileNo: patients.fileNo,
          firstName: patients.firstName,
          lastName: patients.lastName,
          phoneE164: patients.phoneE164,
        })
        .from(patients)
        .where(
          and(
            isNull(patients.deletedAt),
            inArray(
              patients.id,
              rows.map((r) => r.patientId),
            ),
          ),
        )
      const byId = new Map(people.map((p) => [p.id, p]))
      return rows
        .filter((r) => byId.has(r.patientId))
        .map((r) => ({
          patient: byId.get(r.patientId)!,
          charged: r.charged,
          paid: r.paid,
          balance: r.balance,
          oldestDebtAt: r.oldestDebtAt,
          lastPaymentAt: r.lastPaymentAt,
          overdue: overdue.get(r.patientId) ?? null,
        }))
        .sort((a, b) => b.balance - a.balance)
    })
  }

  /** Performed (net) amount per doctor in a period and the commission on it. */
  earnings(actor: ClinicScopedActor, input: FinancePeriodInput) {
    return this.db.tx(actor, async (tx) => {
      const doctor = sql<string>`coalesce(${treatmentPlans.doctorId}, ${treatmentPlanItems.doneBy})`
      const done = await tx
        .select({
          membershipId: doctor,
          count: sql<number>`count(*)::int`,
          total: sql<string>`sum(${net})`,
          gross: sql<string>`sum(${treatmentPlanItems.price})`,
        })
        .from(treatmentPlanItems)
        .innerJoin(treatmentPlans, this.itemPlanJoin())
        .where(
          and(
            eq(treatmentPlanItems.status, "done"),
            gte(treatmentPlanItems.doneAt, new Date(input.from)),
            lt(treatmentPlanItems.doneAt, new Date(input.to)),
          ),
        )
        .groupBy(doctor)
      const people = await tx
        .select({
          membershipId: memberships.id,
          fullName: users.fullName,
          role: memberships.role,
          isActive: memberships.isActive,
          rateBp: doctorProfiles.commissionRateBp,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          doctorProfiles,
          and(
            eq(doctorProfiles.clinicId, memberships.clinicId),
            eq(doctorProfiles.membershipId, memberships.id),
          ),
        )
      const stats = new Map(done.map((d) => [d.membershipId, d]))
      return people
        .filter((p) => stats.has(p.membershipId) || (p.isActive && TREATING_ROLES.includes(p.role)))
        .map((p) => {
          const s = stats.get(p.membershipId)
          const total = Number(s?.total ?? 0)
          return {
            ...p,
            count: s?.count ?? 0,
            gross: Number(s?.gross ?? 0),
            total,
            commission: p.rateBp === null ? null : Math.round((total * p.rateBp) / 10_000),
          }
        })
        .sort((a, b) => b.total - a.total || a.fullName.localeCompare(b.fullName, "tr"))
    })
  }

  setCommission(actor: ClinicScopedActor, membershipId: string, input: CommissionInput) {
    return this.db.tx(actor, async (tx) => {
      const [m] = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .where(eq(memberships.id, membershipId))
      if (!m) throw notFound()
      await tx
        .insert(doctorProfiles)
        .values({ membershipId, clinicId: actor.clinicId, commissionRateBp: input.rateBp })
        .onConflictDoUpdate({
          target: doctorProfiles.membershipId,
          set: { commissionRateBp: input.rateBp },
        })
      await this.audit.record(tx, actor, {
        action: "commission.update",
        entityType: "membership",
        entityId: membershipId,
        meta: { rateBp: input.rateBp },
      })
      return { membershipId, rateBp: input.rateBp }
    })
  }

  // --- instalments ----------------------------------------------------------

  createSchedule(actor: ClinicScopedActor, patientId: string, input: InstallmentPlanInput) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      if (await this.activeScheduleRow(tx, patientId)) throw conflict("SCHEDULE_EXISTS")
      const [plan] = await tx
        .insert(installmentPlans)
        .values({
          clinicId: actor.clinicId,
          patientId,
          total: input.total,
          notes: input.notes || null,
          createdBy: actor.userId,
        })
        .returning({ id: installmentPlans.id })
      await tx.insert(installments).values(
        splitInstallments(input).map((r) => ({
          ...r,
          clinicId: actor.clinicId,
          planId: plan!.id,
        })),
      )
      await this.audit.record(tx, actor, {
        action: "installment_plan.create",
        entityType: "installment_plan",
        entityId: plan!.id,
        patientId,
        meta: { count: input.count },
      })
      return this.activeSchedule(tx, patientId)
    })
  }

  cancelSchedule(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx
        .update(installmentPlans)
        .set({ cancelledAt: new Date() })
        .where(and(eq(installmentPlans.id, id), isNull(installmentPlans.cancelledAt)))
        .returning({ patientId: installmentPlans.patientId })
      if (!p) throw notFound()
      await this.audit.record(tx, actor, {
        action: "installment_plan.cancel",
        entityType: "installment_plan",
        entityId: id,
        patientId: p.patientId,
      })
    })
  }

  // --- expenses -------------------------------------------------------------

  listExpenses(actor: ClinicScopedActor, input: ListExpensesInput) {
    return this.db.tx(actor, (tx) =>
      tx
        .select(expenseColumns)
        .from(expenses)
        .where(
          and(
            gte(expenses.spentOn, input.from),
            lte(expenses.spentOn, input.to),
            input.category ? eq(expenses.category, input.category) : undefined,
          ),
        )
        .orderBy(desc(expenses.spentOn), desc(expenses.createdAt))
        .limit(2000),
    )
  }

  createExpense(actor: ClinicScopedActor, input: ExpenseInput) {
    return this.db.tx(actor, (tx) => this.insertExpense(tx, actor, input))
  }

  /** Inside another module's transaction (a stock purchase, K-031). */
  async insertExpense(tx: Tx, actor: ClinicScopedActor, input: ExpenseInput) {
    if (input.branchId) await this.assertBranch(tx, input.branchId)
    const [e] = await tx
      .insert(expenses)
      .values({
        clinicId: actor.clinicId,
        branchId: input.branchId ?? null,
        category: input.category,
        description: input.description || null,
        amount: input.amount,
        method: input.method,
        spentOn: input.spentOn,
        createdBy: actor.userId,
      })
      .returning(expenseColumns)
    await this.audit.record(tx, actor, {
      action: "expense.create",
      entityType: "expense",
      entityId: e!.id,
      meta: { category: input.category },
    })
    return e!
  }

  updateExpense(actor: ClinicScopedActor, id: string, input: UpdateExpenseInput) {
    return this.db.tx(actor, async (tx) => {
      if (input.branchId) await this.assertBranch(tx, input.branchId)
      const [e] = await tx
        .update(expenses)
        .set({
          category: input.category,
          description: input.description === undefined ? undefined : input.description || null,
          amount: input.amount,
          method: input.method,
          spentOn: input.spentOn,
          branchId: input.branchId,
        })
        .where(eq(expenses.id, id))
        .returning(expenseColumns)
      if (!e) throw notFound()
      await this.audit.record(tx, actor, {
        action: "expense.update",
        entityType: "expense",
        entityId: id,
        meta: { fields: Object.keys(input) },
      })
      return e
    })
  }

  removeExpense(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [e] = await tx
        .delete(expenses)
        .where(eq(expenses.id, id))
        .returning({ category: expenses.category })
      if (!e) throw notFound()
      await this.audit.record(tx, actor, {
        action: "expense.delete",
        entityType: "expense",
        entityId: id,
        meta: { category: e.category },
      })
    })
  }

  // --- helpers --------------------------------------------------------------

  private itemPlanJoin() {
    return and(
      eq(treatmentPlans.clinicId, treatmentPlanItems.clinicId),
      eq(treatmentPlans.id, treatmentPlanItems.planId),
    )
  }

  /** Payments with patient, plan name and collector. */
  private payments(tx: Tx) {
    return tx
      .select(paymentColumns)
      .from(payments)
      .innerJoin(
        patients,
        and(eq(patients.clinicId, payments.clinicId), eq(patients.id, payments.patientId)),
      )
      .leftJoin(
        treatmentPlans,
        and(eq(treatmentPlans.clinicId, payments.clinicId), eq(treatmentPlans.id, payments.planId)),
      )
      .leftJoin(
        collector,
        and(eq(collector.clinicId, payments.clinicId), eq(collector.id, payments.collectedBy)),
      )
      .leftJoin(collectorUser, eq(collectorUser.id, collector.userId))
  }

  private async payment(tx: Tx, id: string) {
    const [p] = await this.payments(tx).where(eq(payments.id, id))
    return p!
  }

  /**
   * Balance of every patient with any money movement: charged (net of done
   * lines), paid (payments − refunds), the oldest unpaid treatment date (paid
   * money covers the oldest treatments first) and the last payment.
   */
  /** Balances of these patients only (an owner's animals, K-045); no row = nothing owed. */
  balancesOf(tx: Tx, patientIds: string[]) {
    return patientIds.length ? this.balances(tx, patientIds) : Promise.resolve([])
  }

  private async balances(tx: Tx, patientIds?: string[]) {
    const only = (col: SQL) =>
      patientIds
        ? sql`and ${col} in (${sql.join(
            patientIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`
        : sql``
    const res = await tx.execute<{
      patient_id: string
      charged: string
      paid: string
      oldest: Date | string | null
      last_paid: Date | string | null
    }>(sql`
      with ch as (
        select p.patient_id, i.done_at, i.id, i.price - i.discount as amt
        from ${treatmentPlanItems} i
        join ${treatmentPlans} p on p.clinic_id = i.clinic_id and p.id = i.plan_id
        where i.status = 'done' ${only(sql`p.patient_id`)}
      ),
      run as (
        select patient_id, done_at,
               sum(amt) over (partition by patient_id order by done_at, id) as cum
        from ch
      ),
      tot as (select patient_id, sum(amt) as charged from ch group by patient_id),
      pay as (
        select patient_id,
               sum(case when kind = 'refund' then -amount else amount end) as paid,
               max(paid_at) filter (where kind = 'payment') as last_paid
        from ${payments}
        where cancelled_at is null ${only(sql`patient_id`)}
        group by patient_id
      )
      select coalesce(tot.patient_id, pay.patient_id) as patient_id,
             coalesce(tot.charged, 0) as charged,
             coalesce(pay.paid, 0) as paid,
             (select min(r.done_at) from run r
               where r.patient_id = tot.patient_id and r.cum > coalesce(pay.paid, 0)) as oldest,
             pay.last_paid
      from tot full join pay on pay.patient_id = tot.patient_id
    `)
    const iso = (v: Date | string | null) => (v === null ? null : new Date(v).toISOString())
    return res.rows.map((r) => ({
      patientId: r.patient_id,
      charged: Number(r.charged),
      paid: Number(r.paid),
      balance: Number(r.charged) - Number(r.paid),
      oldestDebtAt: iso(r.oldest),
      lastPaymentAt: iso(r.last_paid),
    }))
  }

  private async activeScheduleRow(tx: Tx, patientId: string) {
    const [p] = await tx
      .select({
        id: installmentPlans.id,
        total: installmentPlans.total,
        startsAt: installmentPlans.startsAt,
        notes: installmentPlans.notes,
        createdAt: installmentPlans.createdAt,
      })
      .from(installmentPlans)
      .where(and(eq(installmentPlans.patientId, patientId), isNull(installmentPlans.cancelledAt)))
      .orderBy(desc(installmentPlans.createdAt))
      .limit(1)
    return p
  }

  /** The patient's active schedule with each instalment's state, or null. */
  private async activeSchedule(tx: Tx, patientId: string) {
    const plan = await this.activeScheduleRow(tx, patientId)
    if (!plan) return null
    const rows = await tx
      .select({
        id: installments.id,
        seq: installments.seq,
        dueDate: installments.dueDate,
        amount: installments.amount,
      })
      .from(installments)
      .where(eq(installments.planId, plan.id))
      .orderBy(asc(installments.seq))
    const [paid] = await tx
      .select({ total: sql<string>`coalesce(sum(${signed}), 0)` })
      .from(payments)
      .where(
        and(
          eq(payments.patientId, patientId),
          isNull(payments.cancelledAt),
          gte(payments.paidAt, plan.startsAt),
        ),
      )
    const items = scheduleStatus(rows, Number(paid!.total))
    return { ...plan, paid: Number(paid!.total), installments: items }
  }

  /**
   * Every active schedule of the clinic with its patient and each
   * instalment's state, in three queries (instalments list, debtors,
   * notifications).
   */
  async schedules(tx: Tx, on = today()) {
    const plans = await tx
      .select({
        id: installmentPlans.id,
        patientId: installmentPlans.patientId,
        startsAt: installmentPlans.startsAt,
        patient: {
          id: patients.id,
          fileNo: patients.fileNo,
          firstName: patients.firstName,
          lastName: patients.lastName,
          phoneE164: patients.phoneE164,
        },
      })
      .from(installmentPlans)
      .innerJoin(
        patients,
        and(
          eq(patients.clinicId, installmentPlans.clinicId),
          eq(patients.id, installmentPlans.patientId),
        ),
      )
      .where(and(isNull(installmentPlans.cancelledAt), isNull(patients.deletedAt)))
    if (!plans.length) return []
    const ids = plans.map((p) => p.id)
    const rows = await tx
      .select({
        id: installments.id,
        planId: installments.planId,
        seq: installments.seq,
        dueDate: installments.dueDate,
        amount: installments.amount,
      })
      .from(installments)
      .where(inArray(installments.planId, ids))
      .orderBy(asc(installments.seq))
    // Net money each plan's patient paid since that plan started.
    const paid = await tx
      .select({ planId: installmentPlans.id, total: sql<string>`coalesce(sum(${signed}), 0)` })
      .from(installmentPlans)
      .innerJoin(
        payments,
        and(
          eq(payments.clinicId, installmentPlans.clinicId),
          eq(payments.patientId, installmentPlans.patientId),
          isNull(payments.cancelledAt),
          gte(payments.paidAt, installmentPlans.startsAt),
        ),
      )
      .where(inArray(installmentPlans.id, ids))
      .groupBy(installmentPlans.id)
    const paidBy = new Map(paid.map((p) => [p.planId, Number(p.total)]))
    return plans.map((p) => ({
      ...p,
      installments: scheduleStatus(
        rows.filter((r) => r.planId === p.id),
        paidBy.get(p.id) ?? 0,
        on,
      ),
    }))
  }

  /** Overdue instalment count and amount per patient with an active schedule. */
  private async overdueByPatient(tx: Tx) {
    const out = new Map<string, { count: number; amount: number }>()
    for (const s of await this.schedules(tx)) {
      const late = s.installments.filter((i) => i.status === "overdue")
      if (late.length)
        out.set(s.patientId, {
          count: late.length,
          amount: late.reduce((sum, i) => sum + i.amount - i.paid, 0),
        })
    }
    return out
  }

  /** Every unpaid instalment of the clinic, soonest first (Finans → Taksitler). */
  installments(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) =>
      (await this.schedules(tx))
        .flatMap((s) =>
          s.installments
            .filter((i) => i.status !== "paid")
            .map(({ planId: _, ...i }) => ({ ...i, planId: s.id, patient: s.patient })),
        )
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.seq - b.seq),
    )
  }

  private async assertPatient(tx: Tx, patientId: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }

  private async assertBranch(tx: Tx, branchId: string) {
    const [b] = await tx.select({ id: branches.id }).from(branches).where(eq(branches.id, branchId))
    if (!b) throw badRequest("INVALID_BRANCH")
  }
}

/** Date → YYYY-MM-DD in the clinic's calendar (expense dates are plain dates). */
function day(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d)
}
