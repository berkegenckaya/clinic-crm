import { Controller, Delete, Get, HttpCode, Post, Put } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  smsSettingsSchema,
  testSmsSchema,
  type SmsSettingsInput,
  type TestSmsInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../../common/actor.js"
import { RequirePermission } from "../../common/decorators.js"
import { ZodBody } from "../../common/openapi.js"
import { SmsService } from "./sms.service.js"

/** The clinic's SMS provider account (K-041). The password is write-only. */
@ApiTags("messaging")
@Controller("integrations/sms")
export class SmsController {
  constructor(private readonly sms: SmsService) {}

  @RequirePermission("clinic.settings.manage")
  @Get()
  get(@CurrentActor() actor: ClinicScopedActor) {
    return this.sms.settings(actor)
  }

  @RequirePermission("clinic.settings.manage")
  @Put()
  save(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(smsSettingsSchema) body: SmsSettingsInput,
  ) {
    return this.sms.save(actor, body)
  }

  @RequirePermission("clinic.settings.manage")
  @HttpCode(204)
  @Delete()
  remove(@CurrentActor() actor: ClinicScopedActor) {
    return this.sms.remove(actor)
  }

  /** Sends a test text to the given (staff) number and stores the outcome. */
  @RequirePermission("clinic.settings.manage")
  @HttpCode(200)
  @Post("test")
  test(@CurrentActor() actor: ClinicScopedActor, @ZodBody(testSmsSchema) body: TestSmsInput) {
    return this.sms.test(actor, body)
  }
}
