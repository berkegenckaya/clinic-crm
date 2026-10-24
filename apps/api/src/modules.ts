import { Global, Module, type DynamicModule } from "@nestjs/common"
import { APP_GUARD } from "@nestjs/core"
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler"
import { AppointmentsController } from "./appointments/appointments.controller.js"
import { AppointmentsService } from "./appointments/appointments.service.js"
import { AssistantController } from "./assistant/assistant.controller.js"
import { AssistantService } from "./assistant/assistant.service.js"
import { AssistantActions } from "./assistant/assistant.actions.js"
import { AssistantInsights } from "./assistant/assistant.insights.js"
import { AssistantUsage } from "./assistant/assistant.usage.js"
import { AssistantTools } from "./assistant/assistant.tools.js"
import {
  AnamnesisController,
  CatalogController,
  ClinicalController,
} from "./clinical/clinical.controller.js"
import { AnamnesisService } from "./clinical/anamnesis.service.js"
import { CatalogService } from "./clinical/catalog.service.js"
import { ClinicalService } from "./clinical/clinical.service.js"
import { AuditService } from "./audit/audit.service.js"
import { ENV, type Env } from "./config/env.js"
import { FilesController, StorageController } from "./files/files.controller.js"
import { FilesService } from "./files/files.service.js"
import { StorageService } from "./files/storage.service.js"
import { ImportsController } from "./imports/imports.controller.js"
import { ImportsService } from "./imports/imports.service.js"
import { FinanceController } from "./finance/finance.controller.js"
import { FinanceService } from "./finance/finance.service.js"
import { NotificationsController } from "./notifications/notifications.controller.js"
import { NotificationsService } from "./notifications/notifications.service.js"
import { DbService } from "./db/db.service.js"
import { HealthController } from "./health/health.controller.js"
import { AuthController } from "./identity/auth.controller.js"
import { AuthGuard } from "./identity/auth.guard.js"
import { AuthService } from "./identity/auth.service.js"
import { MailService } from "./identity/mail.service.js"
import { MembershipService } from "./identity/membership.service.js"
import { PasswordService } from "./identity/password.service.js"
import { SessionsService } from "./identity/sessions.service.js"
import { TokensService } from "./identity/tokens.service.js"
import { TotpService } from "./identity/totp.service.js"
import { ExportsController } from "./patients/exports.controller.js"
import { InventoryController } from "./inventory/inventory.controller.js"
import { InventoryService } from "./inventory/inventory.service.js"
import { MessagingController } from "./messaging/messaging.controller.js"
import { MessagingService } from "./messaging/messaging.service.js"
import { ReportsController } from "./reports/reports.controller.js"
import { ReportsService } from "./reports/reports.service.js"
import { PatientsController } from "./patients/patients.controller.js"
import { PatientsService } from "./patients/patients.service.js"
import { PlatformAuthService } from "./platform/platform-auth.service.js"
import {
  AnnouncementsController,
  PlatformAuthController,
  PlatformController,
} from "./platform/platform.controller.js"
import { PlatformOpsService } from "./platform/platform-ops.service.js"
import { PlatformService } from "./platform/platform.service.js"
import { ClinicAccountService } from "./platform/clinic-account.service.js"
import { TenancyController } from "./tenancy/tenancy.controller.js"
import { TenancyService } from "./tenancy/tenancy.service.js"
import { ValkeyService } from "./valkey/valkey.service.js"
import { SmsController } from "./messaging/sms/sms.controller.js"
import { SmsService } from "./messaging/sms/sms.service.js"
import { RealtimeController } from "./realtime/realtime.controller.js"
import { RealtimeService } from "./realtime/realtime.service.js"
import { AnimalsService } from "./veterinary/animals.service.js"
import { ClientsService } from "./veterinary/clients.service.js"
import { LabsService } from "./veterinary/labs.service.js"
import { PackagesService } from "./veterinary/packages.service.js"
import { VaccinationsService } from "./veterinary/vaccinations.service.js"
import { VisitsService } from "./veterinary/visits.service.js"
import { VeterinaryController } from "./veterinary/veterinary.controller.js"

/** Infrastructure every module may use. */
@Global()
@Module({})
class CoreModule {
  static forRoot(env: Env): DynamicModule {
    const providers = [
      { provide: ENV, useValue: env },
      DbService,
      ValkeyService,
      RealtimeService,
      AuditService,
      // Read by the guard on every clinic request (K-034).
      ClinicAccountService,
    ]
    return { module: CoreModule, providers, exports: providers }
  }
}

const identityProviders = [
  AuthService,
  AuthGuard,
  MailService,
  MembershipService,
  PasswordService,
  SessionsService,
  TokensService,
  TotpService,
]

@Module({ controllers: [AuthController], providers: identityProviders, exports: identityProviders })
class IdentityModule {}

@Module({
  imports: [IdentityModule],
  controllers: [TenancyController],
  providers: [TenancyService],
  exports: [TenancyService],
})
class TenancyModule {}

@Module({
  controllers: [PatientsController, ExportsController],
  providers: [PatientsService],
  exports: [PatientsService],
})
class PatientsModule {}

@Module({
  imports: [IdentityModule, PatientsModule],
  controllers: [PlatformAuthController, PlatformController, AnnouncementsController],
  // AssistantUsage only reads Valkey counters (AI usage per clinic).
  providers: [PlatformAuthService, PlatformService, PlatformOpsService, AssistantUsage],
  exports: [PlatformAuthService],
})
export class PlatformModule {}

@Module({
  controllers: [FilesController, StorageController],
  providers: [FilesService, StorageService],
  exports: [FilesService, StorageService],
})
class FilesModule {}

@Module({
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
class AppointmentsModule {}

@Module({
  imports: [PatientsModule, AppointmentsModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
class ImportsModule {}

@Module({
  controllers: [FinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
class FinanceModule {}

@Module({
  imports: [FinanceModule],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
class InventoryModule {}

@Module({
  imports: [InventoryModule],
  controllers: [CatalogController, ClinicalController, AnamnesisController],
  providers: [CatalogService, ClinicalService, AnamnesisService],
  exports: [CatalogService, ClinicalService, AnamnesisService],
})
class ClinicalModule {}

@Module({
  imports: [FinanceModule, InventoryModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
class NotificationsModule {}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
class ReportsModule {}

@Module({
  imports: [FinanceModule],
  controllers: [MessagingController, SmsController],
  providers: [MessagingService, SmsService],
  exports: [MessagingService],
})
class MessagingModule {}

@Module({
  imports: [
    PatientsModule,
    AppointmentsModule,
    ClinicalModule,
    FinanceModule,
    NotificationsModule,
    ReportsModule,
    InventoryModule,
    MessagingModule,
    TenancyModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    AssistantTools,
    AssistantActions,
    AssistantInsights,
    AssistantUsage,
  ],
  exports: [AssistantService],
})
class AssistantModule {}

/**
 * Owners, animals (K-045), vaccinations (K-046), packages (K-050), visits
 * (K-051) and lab results (K-052) of veterinary clinics.
 */
@Module({
  imports: [
    PatientsModule,
    FinanceModule,
    ClinicalModule,
    InventoryModule,
    FilesModule,
    AssistantModule,
  ],
  controllers: [VeterinaryController],
  providers: [
    ClientsService,
    AnimalsService,
    VaccinationsService,
    PackagesService,
    VisitsService,
    LabsService,
  ],
  exports: [ClientsService, AnimalsService, VaccinationsService],
})
class VeterinaryModule {}

@Module({ controllers: [RealtimeController] })
class RealtimeModule {}

@Module({ controllers: [HealthController] })
class HealthModule {}

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreModule.forRoot(env),
        // In-memory counters: correct for the single API instance. Switch to a
        // Valkey-backed store before running a second instance (docs/BACKLOG.md).
        ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 300 }]),
        IdentityModule,
        TenancyModule,
        PatientsModule,
        FilesModule,
        AppointmentsModule,
        ImportsModule,
        ClinicalModule,
        FinanceModule,
        NotificationsModule,
        ReportsModule,
        InventoryModule,
        MessagingModule,
        VeterinaryModule,
        AssistantModule,
        RealtimeModule,
        PlatformModule,
        HealthModule,
      ],
      providers: [
        // Order matters: rate limit first, then authentication/authorization.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useExisting: AuthGuard },
      ],
    }
  }
}
