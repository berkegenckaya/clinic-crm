import { z } from "zod"

// --- finance (K-024) --------------------------------------------------------
export const PAYMENT_KINDS = ["payment", "refund"] as const
export type PaymentKind = (typeof PAYMENT_KINDS)[number]
export const PAYMENT_METHODS = ["cash", "card", "transfer", "other"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const EXPENSE_CATEGORIES = [
  "rent",
  "salary",
  "lab",
  "supplies",
  "utilities",
  "tax",
  "marketing",
  "other",
] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

const uuid = z.uuid()
/** Kuruş, more than zero, up to one billion lira. */
const amount = z.number().int().min(1).max(100_000_000_000)
const datetime = z.iso.datetime({ offset: true })
const day = z.iso.date()
const notes = z.string().max(1000)

export const paymentSchema = z.object({
  kind: z.enum(PAYMENT_KINDS).default("payment"),
  method: z.enum(PAYMENT_METHODS),
  amount,
  /** Defaults to now; a past date records money taken earlier. */
  paidAt: datetime.optional(),
  planId: uuid.optional(),
  branchId: uuid.optional(),
  notes: notes.optional(),
})
export const cancelPaymentSchema = z.object({ reason: z.string().trim().min(3).max(500) })
export const listPaymentsSchema = z
  .object({
    from: datetime,
    to: datetime,
    method: z.enum(PAYMENT_METHODS).optional(),
    includeCancelled: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => v === "true"),
    limit: z.coerce.number().int().min(1).max(2000).default(500),
  })
  .refine((v) => Date.parse(v.to) > Date.parse(v.from), "Tarih aralığı geçersiz")

/** Clinic totals for a period (Finans → Özet / Kasa). */
export const financePeriodSchema = z.object({ from: datetime, to: datetime }).refine((v) => {
  const span = Date.parse(v.to) - Date.parse(v.from)
  return span > 0 && span <= 3700 * 86_400_000
}, "Tarih aralığı geçersiz")

/** Splits `total` into `count` equal instalments (remainder on the last), one per interval. */
export const installmentPlanSchema = z.object({
  total: amount,
  count: z.number().int().min(1).max(60),
  firstDueDate: day,
  intervalMonths: z.number().int().min(1).max(12).default(1),
  notes: notes.optional(),
})

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().max(300).optional(),
  amount,
  method: z.enum(PAYMENT_METHODS),
  spentOn: day,
  branchId: uuid.optional(),
})
export const updateExpenseSchema = expenseSchema.partial().extend({
  description: z.string().trim().max(300).nullable().optional(),
  branchId: uuid.nullable().optional(),
})
export const listExpensesSchema = z.object({
  from: day,
  to: day,
  category: z.enum(EXPENSE_CATEGORIES).optional(),
})

/** Commission in basis points (1250 = 12.50 %); null clears it. */
export const commissionSchema = z.object({
  rateBp: z.number().int().min(0).max(10_000).nullable(),
})

export type PaymentInput = z.infer<typeof paymentSchema>
export type CancelPaymentInput = z.infer<typeof cancelPaymentSchema>
export type ListPaymentsInput = z.infer<typeof listPaymentsSchema>
export type FinancePeriodInput = z.infer<typeof financePeriodSchema>
export type InstallmentPlanInput = z.infer<typeof installmentPlanSchema>
export type ExpenseInput = z.infer<typeof expenseSchema>
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>
export type ListExpensesInput = z.infer<typeof listExpensesSchema>
export type CommissionInput = z.infer<typeof commissionSchema>
