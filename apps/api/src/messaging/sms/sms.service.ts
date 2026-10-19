import { Inject, Injectable } from "@nestjs/common"
import { and, eq, inArray } from "drizzle-orm"
import type { SmsSettings, SmsSettingsInput, TestSmsInput } from "@clinic/contracts"
import { clinicIntegrations, messages } from "@clinic/db"
import type { ClinicScopedActor } from "../../common/actor.js"
import { decrypt, encrypt } from "../../common/crypto.js"
import { badRequest } from "../../common/errors.js"
import { normalizePhone } from "../../common/phone.js"
import { AuditService } from "../../audit/audit.service.js"
import { ENV, type Env } from "../../config/env.js"
import { DbService, type Tx } from "../../db/db.service.js"
import { type SmsContent, type SmsCredentials, type SmsResult, sendNetgsm } from "./netgsm.js"

type Integration = typeof clinicIntegrations.$inferSelect

/**
 * The clinic's own SMS account (K-041). Messages are sent right after they
 * are saved (one provider request per batch); a queue with retries replaces
 * the inline call in F3. Logs and audit carry only counts and provider codes.
 */
@Injectable()
export class SmsService {
  private readonly key: Buffer

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {
    this.key = Buffer.from(env.DATA_ENCRYPTION_KEY, "base64")
  }

  /** Enabled SMS integration of the actor's clinic, if any. */
  async active(tx: Tx): Promise<Integration | null> {
    const [row] = await tx
      .select()
      .from(clinicIntegrations)
      .where(and(eq(clinicIntegrations.kind, "sms"), eq(clinicIntegrations.isEnabled, true)))
    return row ?? null
  }

  settings(actor: ClinicScopedActor): Promise<SmsSettings> {
    return this.db.tx(actor, async (tx) => view(await this.row(tx)))
  }

  save(actor: ClinicScopedActor, input: SmsSettingsInput): Promise<SmsSettings> {
    return this.db.tx(actor, async (tx) => {
      const current = await this.row(tx)
      if (!current && !input.password) throw badRequest("SMS_PASSWORD_REQUIRED")
      const changedAccount =
        !current ||
        !!input.password ||
        current.username !== input.username ||
        current.header !== input.header
      const values = {
        provider: input.provider,
        username: input.username,
        header: input.header,
        isEnabled: input.enabled,
        updatedBy: actor.userId,
        ...(input.password ? { secret: encrypt(this.key, input.password) } : {}),
        // A new account must be tested again.
        ...(changedAccount ? { verifiedAt: null, lastError: null } : {}),
      }
      const [row] = current
        ? await tx
            .update(clinicIntegrations)
            .set(values)
            .where(eq(clinicIntegrations.id, current.id))
            .returning()
        : await tx
            .insert(clinicIntegrations)
            .values({
              ...values,
              clinicId: actor.clinicId,
              kind: "sms",
              secret: encrypt(this.key, input.password!),
            })
            .returning()
      await this.audit.record(tx, actor, {
        action: "integration.sms.update",
        entityType: "clinic_integration",
        entityId: row!.id,
        meta: {
          provider: input.provider,
          enabled: input.enabled,
          passwordChanged: !!input.password,
        },
      })
      return view(row!)
    })
  }

  remove(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const [row] = await tx
        .delete(clinicIntegrations)
        .where(eq(clinicIntegrations.kind, "sms"))
        .returning({ id: clinicIntegrations.id })
      if (row)
        await this.audit.record(tx, actor, {
          action: "integration.sms.delete",
          entityType: "clinic_integration",
          entityId: row.id,
        })
    })
  }

  /** Sends a fixed test text to a staff number (not a patient, so no message row). */
  async test(actor: ClinicScopedActor, input: TestSmsInput): Promise<SmsSettings> {
    const to = normalizePhone(input.phone)!
    const row = await this.db.tx(actor, (tx) => this.row(tx))
    if (!row) throw badRequest("SMS_NOT_CONFIGURED")
    const result = await this.call(row, [{ to, body: "Klinik CRM SMS ayarı çalışıyor." }], "info")
    return this.db.tx(actor, async (tx) => {
      const [updated] = await tx
        .update(clinicIntegrations)
        .set(result.ok ? { verifiedAt: new Date(), lastError: null } : { lastError: result.code })
        .where(eq(clinicIntegrations.id, row.id))
        .returning()
      await this.audit.record(tx, actor, {
        action: "integration.sms.test",
        entityType: "clinic_integration",
        entityId: row.id,
        meta: { ok: result.ok, code: result.ok ? null : result.code },
      })
      if (!result.ok) throw badRequest(`SMS_PROVIDER_${result.code}`)
      return view(updated!)
    })
  }

  /**
   * Sends queued messages (saved by MessagingService.send) and records the
   * outcome on each row. Runs after the saving transaction committed.
   */
  async deliver(actor: ClinicScopedActor, ids: string[], content: SmsContent): Promise<void> {
    if (!ids.length) return
    const { row, rows } = await this.db.tx(actor, async (tx) => ({
      row: await this.active(tx),
      rows: await tx
        .select({ id: messages.id, to: messages.toPhone, body: messages.body })
        .from(messages)
        .where(and(inArray(messages.id, ids), eq(messages.status, "queued"))),
    }))
    if (!rows.length) return
    const result: SmsResult = row
      ? await this.call(row, rows, content)
      : { ok: false, code: "SMS_NOT_CONFIGURED", retryable: false }
    await this.db.tx(actor, async (tx) => {
      await tx
        .update(messages)
        .set(
          result.ok
            ? { status: "sent", providerRef: result.ref, sentAt: new Date(), error: null }
            : { status: "failed", error: result.code },
        )
        .where(
          inArray(
            messages.id,
            rows.map((r) => r.id),
          ),
        )
      if (row)
        await tx
          .update(clinicIntegrations)
          .set({ lastError: result.ok ? null : result.code })
          .where(eq(clinicIntegrations.id, row.id))
      await this.audit.record(tx, actor, {
        action: "messages.deliver",
        entityType: "message",
        entityId: rows[0]!.id,
        meta: {
          count: rows.length,
          provider: row?.provider ?? null,
          ok: result.ok,
          code: result.ok ? null : result.code,
        },
      })
    })
  }

  private call(
    row: Integration,
    batch: { to: string; body: string }[],
    content: SmsContent,
  ): Promise<SmsResult> {
    const creds: SmsCredentials = {
      username: row.username,
      password: decrypt(this.key, row.secret),
      header: row.header,
    }
    return sendNetgsm(this.env.NETGSM_API_URL, creds, batch, content)
  }

  private async row(tx: Tx): Promise<Integration | null> {
    const [row] = await tx
      .select()
      .from(clinicIntegrations)
      .where(eq(clinicIntegrations.kind, "sms"))
    return row ?? null
  }
}

function view(row: Integration | null): SmsSettings {
  if (!row) return null
  return {
    provider: row.provider,
    username: row.username,
    header: row.header,
    enabled: row.isEnabled,
    hasPassword: true,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    lastError: row.lastError,
  }
}
