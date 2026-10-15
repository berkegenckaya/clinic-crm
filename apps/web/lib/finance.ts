import type { ExpenseCategory, PaymentKind, PaymentMethod } from "@clinic/contracts"
import type { ToothSurface } from "@clinic/contracts"

// Response shapes of the finance API (K-024). Amounts are kuruş.

export type Payment = {
  id: string
  patientId: string
  planId: string | null
  planName: string | null
  kind: PaymentKind
  method: PaymentMethod
  amount: number
  currency: string
  paidAt: string
  receiptNo: number
  notes: string | null
  collectedByName: string | null
  cancelledAt: string | null
  cancelReason: string | null
  createdAt: string
  patient: { id: string; fileNo: number; firstName: string; lastName: string }
}

export type Charge = {
  id: string
  date: string
  name: string
  tooth: number | null
  surfaces: ToothSurface[]
  jaw: "upper" | "lower" | null
  price: number
  discount: number
  planId: string
  planName: string
}

export type InstallmentStatus = "paid" | "partial" | "overdue" | "due"

export type InstallmentPlan = {
  id: string
  total: number
  startsAt: string
  notes: string | null
  createdAt: string
  paid: number
  installments: {
    id: string
    seq: number
    dueDate: string
    amount: number
    paid: number
    status: InstallmentStatus
  }[]
}

export type Account = {
  summary: {
    charged: number
    discount: number
    received: number
    refunded: number
    /** Positive: the patient owes; negative: money in advance. */
    balance: number
    planned: number
  }
  charges: Charge[]
  payments: Payment[]
  plans: { id: string; name: string }[]
  installmentPlan: InstallmentPlan | null
}

export type FinanceSummary = {
  received: number
  refunded: number
  net: number
  byMethod: { method: PaymentMethod; kind: PaymentKind; count: number; total: number }[]
  expenses: number
  byCategory: { category: ExpenseCategory; count: number; total: number }[]
  charged: number
  doneCount: number
  receivable: number
  debtorCount: number
  advance: number
}

export type Debtor = {
  patient: {
    id: string
    fileNo: number
    firstName: string
    lastName: string
    phoneE164: string | null
  }
  charged: number
  paid: number
  balance: number
  oldestDebtAt: string | null
  lastPaymentAt: string | null
  overdue: { count: number; amount: number } | null
}

export type Expense = {
  id: string
  branchId: string | null
  category: ExpenseCategory
  description: string | null
  amount: number
  currency: string
  method: PaymentMethod
  /** YYYY-MM-DD */
  spentOn: string
  createdAt: string
}

export type Earning = {
  membershipId: string
  fullName: string
  role: string
  isActive: boolean
  rateBp: number | null
  count: number
  gross: number
  total: number
  commission: number | null
}

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Nakit",
  card: "Kredi / banka kartı",
  transfer: "Havale / EFT",
  other: "Diğer",
}

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  rent: "Kira",
  salary: "Maaş / personel",
  lab: "Laboratuvar",
  supplies: "Malzeme",
  utilities: "Fatura (elektrik, su, internet)",
  tax: "Vergi / SGK",
  marketing: "Reklam / pazarlama",
  other: "Diğer",
}

export const INSTALLMENT_LABELS: Record<InstallmentStatus, string> = {
  paid: "Ödendi",
  partial: "Kısmi",
  overdue: "Gecikti",
  due: "Bekliyor",
}

/** Theme tokens only (K-018): chart-2 good, chart-3/4 warning. */
export const INSTALLMENT_STYLES: Record<InstallmentStatus, string> = {
  paid: "border-chart-2/40 bg-chart-2/10 text-chart-2",
  partial: "border-chart-1/40 bg-chart-1/10 text-chart-1",
  overdue: "border-destructive/40 bg-destructive/10 text-destructive",
  due: "",
}

export const patientName = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`

/** Signed effect on what the patient has paid. */
export const signedAmount = (p: Pick<Payment, "kind" | "amount">) =>
  p.kind === "refund" ? -p.amount : p.amount

export const daysSince = (iso: string | null) =>
  iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null

// --- periods ----------------------------------------------------------------
export type Period =
  "today" | "this_week" | "this_month" | "last_month" | "last_3_months" | "this_year" | "custom"

export const PERIOD_LABELS: Record<Period, string> = {
  today: "Bugün",
  this_week: "Bu hafta",
  this_month: "Bu ay",
  last_month: "Geçen ay",
  last_3_months: "Son 3 ay",
  this_year: "Bu yıl",
  custom: "Tarih aralığı",
}

/** "2026-10-15" in local time. */
export const dateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Local-time bounds of a period: ISO instants for the API, plus inclusive YYYY-MM-DD days. */
export function periodRange(p: Period, custom: { from: string; to: string }) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()
  const [from, to] =
    p === "today"
      ? [new Date(y, m, d), new Date(y, m, d + 1)]
      : p === "this_week"
        ? [new Date(y, m, d - ((now.getDay() + 6) % 7)), new Date(y, m, d + 1)]
        : p === "this_month"
          ? [new Date(y, m, 1), new Date(y, m + 1, 1)]
          : p === "last_month"
            ? [new Date(y, m - 1, 1), new Date(y, m, 1)]
            : p === "last_3_months"
              ? [new Date(y, m - 2, 1), new Date(y, m + 1, 1)]
              : p === "this_year"
                ? [new Date(y, 0, 1), new Date(y + 1, 0, 1)]
                : [new Date(`${custom.from}T00:00:00`), new Date(`${custom.to}T00:00:00`)]
  // Custom "to" is the last day shown: the range ends at the next midnight.
  const end = p === "custom" ? new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1) : to
  const lastDay = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1)
  return {
    from: from.toISOString(),
    to: end.toISOString(),
    fromDay: dateInput(from),
    toDay: dateInput(lastDay),
  }
}

/** One unpaid instalment of the clinic (Finans → Taksitler). */
export type InstallmentRow = {
  id: string
  planId: string
  seq: number
  dueDate: string
  amount: number
  paid: number
  status: InstallmentStatus
  patient: {
    id: string
    fileNo: number
    firstName: string
    lastName: string
    phoneE164: string | null
  }
}
