import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common"
import { createOpenAI } from "@ai-sdk/openai"
import {
  convertToModelMessages,
  isStepCount,
  streamText,
  toUIMessageStream,
  validateUIMessages,
  type LanguageModel,
} from "ai"
import { eq } from "drizzle-orm"
import { createHmac } from "node:crypto"
import type { AssistantContext, AssistantStatus } from "@clinic/contracts"
import { clinics } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, forbidden } from "../common/errors.js"
import { ENV, type Env } from "../config/env.js"
import { DbService } from "../db/db.service.js"
import { AuditService } from "../audit/audit.service.js"
import { today } from "../finance/finance.service.js"
import { APPROVAL_TOOLS, AssistantToolError, AssistantTools } from "./assistant.tools.js"
import { longDay } from "./time.js"

const PAGES: [string, string][] = [
  ["/patients/", "hasta kartı"],
  ["/patients", "hasta listesi"],
  ["/appointments", "randevu takvimi"],
  ["/treatments", "Tedaviler sayfası"],
  ["/finance", "Finans sayfası"],
  ["/notifications", "Bildirimler"],
  ["/dashboard", "gösterge paneli"],
]

/** What the member is looking at, without names: page, open patient's id, calendar day. */
function pageContext(context: AssistantContext | undefined): string {
  if (!context) return ""
  const page = PAGES.find(([prefix]) => context.path.startsWith(prefix))?.[1]
  const lines = [
    page ? `Kullanıcının açık sayfası: ${page}.` : "",
    context.patientId
      ? `Açık hasta kartının patientId'si: ${context.patientId}. Kullanıcı ad vermeden "bu hasta", "hastanın", "borcu var mı" gibi sorarsa ve sohbette başka bir hasta konuşulmuyorsa bu hastayı kullan.`
      : "",
    context.date ? `Takvimde açık gün: ${context.date} ("bu gün", "o gün" bu tarihtir).` : "",
  ].filter(Boolean)
  return lines.length ? `\nBağlam:\n${lines.join("\n")}\n` : ""
}

const instructions = (day: string, toolNames: string[], context?: AssistantContext) => `
Sen bir diş kliniği yönetim yazılımının asistanısın. Klinik personeline kliniğin verileri hakkında kısa, Türkçe cevaplar verirsin.

Bugün: ${longDay(day)} (${day}). "Yarın", "bu hafta", "geçen ay" gibi ifadeleri bu tarihe göre YYYY-AA-GG günlerine çevir. Hafta pazartesi başlar.
${pageContext(context)}
Kurallar:
- Veriyi yalnız araçlardan al; araç sonucu olmayan hiçbir bilgiyi uydurma.
- Kullanıcı bir hastadan adıyla söz ederse önce findPatients ile ara. Birden çok eşleşme varsa hangisi olduğunu sor (liste kullanıcıya kart olarak gösteriliyor). Tek eşleşme varsa doğrudan devam et.
- Sohbetin devamlılığı: önceki araç sonuçlarındaki patientId'leri hatırla. Kullanıcı "bu hasta", "hastamız", "onun" gibi bir hastaya geri dönerse ve önceki sonuçta tek hasta varsa o patientId'yi kullan; birden çok hasta varsa hangisi olduğunu sor (ör. "saat 10:00'daki mi?").
- Telefon, e-posta gibi iletişim bilgisi sorulursa showPatient ile kişi kartını göster.
- Araç sonuçları kullanıcıya kart/tablo olarak zaten gösteriliyor ve ad, telefon gibi ayrıntılar kartta var. Sana yalnız özet ve patientId gelir; adları sen göremezsin. "Ad görünmüyor" deme, listeyi tekrar yazma; 1-2 cümlelik bir özet ver ve gerekirse karta yönlendir. patientId'yi ve diğer id'leri asla kullanıcıya yazma.
- Düz metin yaz, Markdown kullanma.
- Yazma işlemleri: yalnız createAppointment (randevu) ve recordPayment (tahsilat). İkisi de kullanıcıya onay kartı gösterir; kullanıcı onaylamadan hiçbir şey kaydedilmez. Çağırmadan önce eksik bilgiyi tek soruda iste:
  - Randevu: hasta, gün, saat, süre (söylenmezse 30 dk), ünit. Saat veya ünit belli değilse ya da istenen saat doluysa findFreeSlots ile boş saatleri bul; tek uygun ünit varsa onu kullan. Hekim söylenirse findFreeSlots'taki doctors listesinden id'sini kullan.
  - Tahsilat: hasta, tutar (TL), yöntem (nakit=cash, kart=card, havale/EFT=transfer). Yöntem söylenmezse sor.
  - Onay kartını gösterdikten sonra "onaylarsanız kaydedeceğim" gibi kısa bir cümle yaz. Kullanıcı reddederse aynı işlemi tekrar önerme.
  - APPOINTMENT_OVERLAP hatası: o saat dolu; findFreeSlots ile yakın boş saatler öner.
- Randevu iptali/düzenleme, tedavi kaydı, iade gibi diğer değişiklikleri yapamazsın; ilgili sayfayı söyle.
- Tıbbi teşhis veya tedavi önerisi verme.
- Kullanabildiğin araçlar: ${toolNames.join(", ") || "yok"}. Bu araçlarla yapılamayan bir istek gelirse (ya da kullanıcının rolü buna yetmiyorsa) bunu kısaca söyle.
`

/**
 * AI assistant (K-026): a tool-calling chat over the clinic's data. The chat
 * history lives only in the browser; nothing about the conversation is stored
 * here. Each request runs with the member's own permissions.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name)
  private readonly model: LanguageModel | null
  /** Signs approval requests so a crafted history cannot skip the member's "Onayla". */
  private readonly approvalSecret: Buffer

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly tools: AssistantTools,
  ) {
    this.model = env.OPENAI_API_KEY
      ? createOpenAI({ apiKey: env.OPENAI_API_KEY })(env.ASSISTANT_MODEL)
      : null
    this.approvalSecret = createHmac("sha256", Buffer.from(env.JWT_SECRET, "base64"))
      .update("assistant-tool-approval")
      .digest()
  }

  async status(actor: ClinicScopedActor): Promise<AssistantStatus> {
    const clinic = await this.clinic(actor)
    return { enabled: !!clinic.settings.aiAssistant, configured: !!this.model }
  }

  /** Validates the request and returns the UI message stream of the answer. */
  async chat(
    actor: ClinicScopedActor,
    input: { messages: unknown[]; context?: AssistantContext },
    abortSignal: AbortSignal,
  ) {
    const clinic = await this.clinic(actor)
    if (!this.model) throw new ServiceUnavailableException({ code: "ASSISTANT_UNAVAILABLE" })
    if (!clinic.settings.aiAssistant) throw forbidden("ASSISTANT_DISABLED")

    const timeZone = clinic.timezone
    const tools = this.tools.build(actor, timeZone)
    const history = await validateUIMessages({ messages: input.messages, tools }).catch(() => {
      throw badRequest("ASSISTANT_INVALID_MESSAGES")
    })

    // Content-free trail of who used the assistant (KVKK); tools that open a
    // patient record also write patient.view through PatientsService.
    await this.db.tx(actor, (tx) =>
      this.audit.record(tx, actor, { action: "assistant.ask", entityType: "assistant" }),
    )

    const result = streamText({
      model: this.model,
      instructions: instructions(today(timeZone), Object.keys(tools), input.context),
      messages: await convertToModelMessages(history, { tools, ignoreIncompleteToolCalls: true }),
      tools,
      toolApproval: Object.fromEntries(APPROVAL_TOOLS.map((name) => [name, "user-approval"])),
      experimental_toolApprovalSecret: this.approvalSecret,
      stopWhen: isStepCount(6),
      maxOutputTokens: 1500,
      abortSignal,
      // The SDK's default handler console-logs the whole error, request body
      // (prompt, patient data) included. Logged without content below instead.
      onError: () => {},
      // No retention at the provider: answers are not stored for later turns.
      providerOptions: { openai: { store: false, reasoningEffort: "low" } },
    })

    return toUIMessageStream({
      stream: result.stream,
      tools,
      originalMessages: history,
      onError: (error) => {
        // Class and code only: provider errors may echo the prompt.
        if (error instanceof AssistantToolError) return error.message
        if (error instanceof HttpException) {
          const body = error.getResponse() as { code?: string }
          return body.code ?? "ASSISTANT_ERROR"
        }
        this.logger.error(
          JSON.stringify({
            error: error instanceof Error ? error.constructor.name : typeof error,
            status: (error as { statusCode?: number }).statusCode,
          }),
        )
        return "ASSISTANT_ERROR"
      },
    })
  }

  private async clinic(actor: ClinicScopedActor) {
    const [c] = await this.db.tx(actor, (tx) =>
      tx
        .select({ timezone: clinics.timezone, settings: clinics.settings })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId)),
    )
    return c!
  }
}
