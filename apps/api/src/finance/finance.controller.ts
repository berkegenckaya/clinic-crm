import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  cancelPaymentSchema,
  commissionSchema,
  expenseSchema,
  financePeriodSchema,
  installmentPlanSchema,
  listExpensesSchema,
  listPaymentsSchema,
  paymentSchema,
  updateExpenseSchema,
  type CancelPaymentInput,
  type CommissionInput,
  type ExpenseInput,
  type FinancePeriodInput,
  type InstallmentPlanInput,
  type ListExpensesInput,
  type ListPaymentsInput,
  type PaymentInput,
  type UpdateExpenseInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { FinanceService } from "./finance.service.js"

const uuid = new ParseUUIDPipe()

/**
 * Finance (K-024). The front desk (finance.collect) sees a patient's account
 * and takes payments; cancelling, schedules, expenses and clinic-wide views
 * need finance.write / finance.read.
 */
@ApiTags("finance")
@Controller()
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @RequirePermission("finance.collect")
  @Get("patients/:patientId/account")
  account(@CurrentActor() actor: ClinicScopedActor, @Param("patientId", uuid) patientId: string) {
    return this.finance.account(actor, patientId)
  }

  @RequirePermission("finance.collect")
  @Post("patients/:patientId/payments")
  createPayment(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
    @ZodBody(paymentSchema) body: PaymentInput,
  ) {
    return this.finance.createPayment(actor, patientId, body)
  }

  @RequirePermission("finance.write")
  @Post("payments/:id/cancel")
  cancelPayment(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(cancelPaymentSchema) body: CancelPaymentInput,
  ) {
    return this.finance.cancelPayment(actor, id, body)
  }

  @RequirePermission("finance.read")
  @Get("payments")
  listPayments(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listPaymentsSchema) query: ListPaymentsInput,
  ) {
    return this.finance.listPayments(actor, query)
  }

  @RequirePermission("finance.read")
  @Get("finance/summary")
  summary(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(financePeriodSchema) query: FinancePeriodInput,
  ) {
    return this.finance.summary(actor, query)
  }

  @RequirePermission("finance.read")
  @Get("finance/debtors")
  debtors(@CurrentActor() actor: ClinicScopedActor) {
    return this.finance.debtors(actor)
  }

  @RequirePermission("finance.read")
  @Get("finance/installments")
  installments(@CurrentActor() actor: ClinicScopedActor) {
    return this.finance.installments(actor)
  }

  @RequirePermission("finance.read")
  @Get("finance/earnings")
  earnings(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(financePeriodSchema) query: FinancePeriodInput,
  ) {
    return this.finance.earnings(actor, query)
  }

  @RequirePermission("finance.write")
  @Patch("finance/commissions/:membershipId")
  setCommission(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("membershipId", uuid) membershipId: string,
    @ZodBody(commissionSchema) body: CommissionInput,
  ) {
    return this.finance.setCommission(actor, membershipId, body)
  }

  @RequirePermission("finance.write")
  @Post("patients/:patientId/installment-plans")
  createSchedule(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
    @ZodBody(installmentPlanSchema) body: InstallmentPlanInput,
  ) {
    return this.finance.createSchedule(actor, patientId, body)
  }

  @RequirePermission("finance.write")
  @HttpCode(204)
  @Delete("installment-plans/:id")
  cancelSchedule(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.finance.cancelSchedule(actor, id)
  }

  @RequirePermission("finance.read")
  @Get("expenses")
  listExpenses(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listExpensesSchema) query: ListExpensesInput,
  ) {
    return this.finance.listExpenses(actor, query)
  }

  @RequirePermission("finance.write")
  @Post("expenses")
  createExpense(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(expenseSchema) body: ExpenseInput,
  ) {
    return this.finance.createExpense(actor, body)
  }

  @RequirePermission("finance.write")
  @Patch("expenses/:id")
  updateExpense(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateExpenseSchema) body: UpdateExpenseInput,
  ) {
    return this.finance.updateExpense(actor, id, body)
  }

  @RequirePermission("finance.write")
  @HttpCode(204)
  @Delete("expenses/:id")
  removeExpense(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.finance.removeExpense(actor, id)
  }
}
