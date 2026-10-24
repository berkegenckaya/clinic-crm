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
  generateText,
  isStepCount,
  Output,
  streamText,
  toUIMessageStream,
  validateUIMessages,
  type LanguageModel,
  type UIMessage,
} from "ai"
import { eq } from "drizzle-orm"
import { createHmac } from "node:crypto"
import { z } from "zod"
import {
  assistantMessageMetadataSchema as messageMetadataSchema,
  FEATURE_PERMISSIONS,
  type AssistantBriefing,
  type AssistantContext,
  type AssistantPatientSummary,
  type AssistantStatus,
} from "@clinic/contracts"
import { clinics } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, forbidden } from "../common/errors.js"
import { ENV, type Env } from "../config/env.js"
import { DbService } from "../db/db.service.js"
import { AuditService } from "../audit/audit.service.js"
import { today } from "../finance/finance.service.js"
import { ClinicAccountService } from "../platform/clinic-account.service.js"
import { AssistantInsights } from "./assistant.insights.js"
import { AssistantUsage } from "./assistant.usage.js"
import { APPROVAL_TOOLS, AssistantToolError, AssistantTools } from "./assistant.tools.js"
import { longDay } from "./time.js"

/** Reasoning models (GPT-5 family, o-series) take effort / verbosity; GPT-4.x would reject them. */
const tuning = (modelId: string, effort: "low" | "none") =>
  /^(gpt-5|o\d)/.test(modelId) ? { reasoningEffort: effort, textVerbosity: "low" as const } : {}

/** Usage month ("2026-10") in the clinic's time zone. */
const month = (timeZone: string) => today(timeZone).slice(0, 7)

const PAGES: [string, string][] = [
  ["/patients/", "hasta kartı"],
  ["/patients", "hasta listesi"],
  ["/appointments", "randevu takvimi"],
  ["/treatments", "Tedaviler sayfası"],
  ["/finance", "Finans sayfası"],
  ["/notifications", "Bildirimler"],
  ["/dashboard", "gösterge paneli"],
]

/**
 * What the member was looking at when they sent a message, without names:
 * page, open patient's id, calendar day. Stamped on that message (not the
 * system prompt), so earlier turns stay byte-identical and stay cached.
 */
function pageNote(context: AssistantContext): string {
  const page = PAGES.find(([prefix]) => context.path.startsWith(prefix))?.[1]
  const parts = [
    page ? `sayfa: ${page}` : "",
    context.patientId ? `açık hasta patientId: ${context.patientId}` : "",
    context.date ? `takvimde açık gün: ${context.date}` : "",
  ].filter(Boolean)
  return parts.length ? `[Bağlam — ${parts.join("; ")}]` : ""
}

/** Messages of a long chat the model still sees (the UI keeps them all). */
const MODEL_HISTORY = 16

/**
 * The history as the model sees it: the latest messages from a user turn on,
 * each user message with its page note first.
 */
function forModel(history: UIMessage[]): UIMessage[] {
  let from = Math.max(0, history.length - MODEL_HISTORY)
  while (from > 0 && history[from]!.role !== "user") from--
  return history.slice(from).map((m) => {
    const parsed = messageMetadataSchema.safeParse(m.metadata)
    const note = m.role === "user" && parsed.success && parsed.data?.context
    const text = note ? pageNote(note) : ""
    return text ? { ...m, parts: [{ type: "text" as const, text }, ...m.parts] } : m
  })
}

// Everything before the conversation is the same for every request of a role
// on a day (rules, date, tool schemas), so the provider serves it from its
// prompt cache at a tenth of the price (K-029). Keep per-request data out.
const RULES = `
Sen bir diş kliniği yönetim yazılımının asistanısın. Klinik personeline kliniğin verileri hakkında kısa, Türkçe cevaplar verir ve onların isteğiyle kayıt işlemlerini yaparsın.

Kurallar:
- Veriyi yalnız araçlardan al; araç sonucu olmayan hiçbir bilgiyi uydurma.
- Kullanıcı bir hastadan adıyla söz ederse önce findPatients ile ara. Birden çok eşleşme varsa hangisi olduğunu sor (liste kullanıcıya kart olarak gösteriliyor). Tek eşleşme varsa doğrudan devam et.
- Sohbetin devamlılığı: önceki araç sonuçlarındaki id'leri hatırla. Kullanıcı "bu hasta", "hastamız", "onun" gibi bir hastaya geri dönerse ve önceki sonuçta tek hasta varsa o patientId'yi kullan; birden çok hasta varsa hangisi olduğunu sor (ör. "saat 10:00'daki mi?").
- Telefon, e-posta gibi iletişim bilgisi sorulursa showPatient ile kişi kartını göster.
- Araç sonuçları kullanıcıya kart/tablo olarak zaten gösteriliyor ve ad, telefon gibi ayrıntılar kartta var. Sana yalnız özet ve id'ler gelir; adları sen göremezsin. "Ad görünmüyor" deme, listeyi tekrar yazma; 1-2 cümlelik bir özet ver ve gerekirse karta yönlendir. Hiçbir id'yi kullanıcıya yazma.
- Düz metin yaz, Markdown kullanma.
- Kullanıcı mesajının başındaki [Bağlam — …] notu, mesajı yazarken açık olan sayfadır (kullanıcı yazmadı). Ad vermeden "bu hasta", "hastanın", "borcu var mı" gibi sorarsa ve sohbette başka bir hasta konuşulmuyorsa nottaki patientId'yi kullan; "bu gün", "o gün" nottaki takvim günüdür.

Değişiklikler (runActions):
- Kliniğe yazan her işlem (hasta ekleme/düzenleme, randevu verme/taşıma/iptal/geldi-gelmedi, bulgu, tedavi planı, tedavi ekleme/yapıldı/iptal, indirim, anamnez, tahsilat/iade/iptal, taksit, gider, bildirim okundu/ertele) runActions ile yapılır. Kullanıcıya tek onay kartı gösterilir; onaylamadan hiçbir şey kaydedilmez.
- Kullanıcı tek mesajda birden çok işlem isterse hepsini TEK runActions çağrısında, sırayla adım adım ver (s1, s2 …). Yeni oluşturulan kayda sonraki adımda "@s1" ile başvur (ör. yeni hasta → ona randevu).
- Çağırmadan önce gereken id'leri okuma araçlarıyla bul: hasta → findPatients; randevu → listAppointments; plan/tedavi satırı → patientTreatments; bulgu → patientChart; tahsilat/taksit planı → patientAccount; tedavi adı → searchCatalog; ünit/hekim → findFreeSlots veya clinicResources; bildirim → listNotifications.
- Eksik bilgiyi tek soruda iste; tahmin etme. Randevu süresi söylenmezse 30 dk. Saat veya ünit belli değilse ya da istenen saat doluysa findFreeSlots ile boş saat bul; tek uygun ünit varsa onu kullan. Tahsilatta yöntem (nakit=cash, kart=card, havale/EFT=transfer) söylenmezse sor.
- Tutarlar TL olarak verilir (ör. 1250.5). Diş numaraları FDI (11–48, süt dişleri 51–85).
- Tedavi eklerken önce searchCatalog ile ara ve uygun kayıt varsa MUTLAKA catalogId kullan (diş şeması etkisi katalogdan gelir); name yalnız katalogda hiç yoksa. Fiyat söylenmediyse price verme (katalog fiyatı kullanılır); tahsilat tutarını tedavi fiyatı sanma. "Yapıldı/yaptık" denirse done=true.
- Konum katalog kaydının scope'una göre: tooth → teeth; surface → teeth + surfaces (M, O, D, B, L; okluzal=O, mezial=M, distal=D, bukkal/vestibül=B, lingual/palatinal=L); jaw → jaw (upper/lower); mouth → konum yok. Gereken konum söylenmediyse sor.
- İşlem istenince açıklama yazmadan doğrudan runActions'ı çağır; onay kartı kendini anlatır. "Kaydedeceğim/ekleyeceğim" deyip aracı çağırmamak hatadır. Sonuç gelince yalnız ne yapıldığını tek cümleyle söyle. Kullanıcı reddederse aynı işlemi tekrar önerme.
- Sonuçta bir adım failed ise hata kodunu kısaca açıkla (APPOINTMENT_OVERLAP: o saat dolu → findFreeSlots ile yakın boş saat öner; VERSION_CONFLICT: kayıt bu arada değişti; PLAN_NOT_APPROVED: plan onaylı değil). skipped adımlar yapılmadı.
- Kullanıcı bir sayfayı/sekmeyi açmanı ya da belge yazdırmayı (plan, ekstre, makbuz, hasta dosyası) isterse openPage kullan. Bir işlemden sonra kendiliğinden sayfa açma.
- Hasta silme, ekip/rol, şube/ünit, katalog, klinik ayarları ve güvenlik işlemlerini yapamazsın; ilgili sayfayı söyle.
- Tıbbi teşhis veya tedavi önerisi verme.
`

const SUMMARY_RULES = `
Bir diş kliniğinin personeli için hastanın kaydını özetliyorsun. Sana JSON olarak yalnız ziyaret, tedavi ve hesap bilgileri gelir; hastanın adını ve sağlık geçmişini bilmiyorsun.

Kurallar:
- 2-4 kısa cümle, düz Türkçe metin; Markdown, madde işareti, başlık yok.
- Sıra: son ziyaret ve yapılanlar, bekleyen/önerilen tedaviler, borç ve geciken taksit, sıradaki randevu. Personelin bugün yapması gerekebilecek şeyi (tahsilat, bekleyen tedaviye randevu, onay bekleyen plan) öne çıkar.
- Yalnız verideki bilgiyi kullan; olmayan bir alan hakkında bir şey söyleme, uydurma. Hiç veri yoksa "Kayıtta henüz ziyaret, tedavi veya ödeme yok." yaz.
- Tarihleri "12 Ekim" gibi, bugüne yakınsa "dün", "3 hafta önce" gibi yaz. Diş numaralarını olduğu gibi kullan (ör. "36 kanal tedavisi").
- Tıbbi yorum, teşhis veya tedavi önerisi yapma.
`

const LAB_RULES = `
Bir veteriner kliniği için laboratuvar sonuç belgesini (PDF veya fotoğraf) okuyup değerleri çıkarıyorsun.

Kurallar:
- Belgedeki her ölçülen parametreyi bir satır olarak ver; başlık, yorum, hasta/sahip bilgisi satır değildir.
- code: parametre kliniğin panellerindeki bir koda karşılık geliyorsa (ör. "Lökosit" / "WBC" → WBC, "Üre" / "BUN" → BUN) o kodu yaz; yoksa belgedeki kısaltmayı yaz.
- name: Türkçe adı (belgede Türkçe ad varsa o). unit: belgedeki birim, yoksa null.
- value: sayısal sonuç, ondalık nokta ile (ör. "12,5" → 12.5). Sayısal olmayan sonuç ("Negatif", "+2", "Pozitif") text alanına, value null.
- refLow/refHigh: belgede yazan referans aralığı ("5,5 - 19,5" → 5.5 ve 19.5; "< 10" → refLow null, refHigh 10). Belgede yoksa null; kendin uydurma.
- panelId: sonuç kliniğin panellerinden birine uyuyorsa onun id'si, yoksa null. panelName: belgedeki tahlilin adı (ör. "Hemogram").
- takenOn: numune/rapor tarihi YYYY-AA-GG, yoksa null. lab: laboratuvarın adı, yoksa null.
- Okunamayan değeri tahmin etme, satırı atla. Kişi adı, telefon, adres yazma.
`

/** What the model returns for a lab document; checked and matched to the panels by LabsService. */
export const labReadingSchema = z.object({
  panelId: z.string().nullable(),
  panelName: z.string().nullable(),
  takenOn: z.string().nullable(),
  lab: z.string().nullable(),
  values: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      unit: z.string().nullable(),
      value: z.number().nullable(),
      text: z.string().nullable(),
      refLow: z.number().nullable(),
      refHigh: z.number().nullable(),
    }),
  ),
})
export type LabReading = z.infer<typeof labReadingSchema>

const instructions = (
  day: string,
) => `${RULES}- Araçlarla yapılamayan bir istek gelirse (ya da kullanıcının rolü buna yetmiyorsa) bunu kısaca söyle.

Bugün: ${longDay(day)} (${day}). "Yarın", "bu hafta", "geçen ay" gibi ifadeleri bu tarihe göre YYYY-AA-GG günlerine çevir. Hafta pazartesi başlar.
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
  /** Cheaper model for one-shot text without tools (patient summary). */
  private readonly lightModel: LanguageModel | null
  /** Signs approval requests so a crafted history cannot skip the member's "Onayla". */
  private readonly approvalSecret: Buffer

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly tools: AssistantTools,
    private readonly insights: AssistantInsights,
    private readonly usage: AssistantUsage,
    private readonly accounts: ClinicAccountService,
  ) {
    const openai = env.OPENAI_API_KEY ? createOpenAI({ apiKey: env.OPENAI_API_KEY }) : null
    this.model = openai?.(env.ASSISTANT_MODEL) ?? null
    this.lightModel = openai?.(env.ASSISTANT_LIGHT_MODEL) ?? null
    this.approvalSecret = createHmac("sha256", Buffer.from(env.JWT_SECRET, "base64"))
      .update("assistant-tool-approval")
      .digest()
  }

  async status(actor: ClinicScopedActor): Promise<AssistantStatus> {
    const clinic = await this.clinic(actor)
    return {
      enabled: !!clinic.settings.aiAssistant,
      allowed: clinic.allowed,
      configured: !!this.model,
      usage: await this.usage.summary(actor.clinicId, month(clinic.timezone)),
    }
  }

  /** Validates the request and returns the UI message stream of the answer. */
  async chat(actor: ClinicScopedActor, input: { messages: unknown[] }, abortSignal: AbortSignal) {
    const clinic = await this.clinic(actor)
    if (!this.model) throw new ServiceUnavailableException({ code: "ASSISTANT_UNAVAILABLE" })
    if (!clinic.allowed) throw forbidden("FEATURE_DISABLED")
    if (!clinic.settings.aiAssistant) throw forbidden("ASSISTANT_DISABLED")
    await this.usage.assertAllowed(actor.clinicId, month(clinic.timezone))

    const timeZone = clinic.timezone
    const tools = this.tools.build(actor, timeZone, clinic.blocked)
    const history = await validateUIMessages({
      messages: input.messages,
      tools,
      metadataSchema: messageMetadataSchema,
    }).catch(() => {
      throw badRequest("ASSISTANT_INVALID_MESSAGES")
    })

    // Content-free trail of who used the assistant (KVKK); tools that open a
    // patient record also write patient.view through PatientsService.
    await this.db.tx(actor, (tx) =>
      this.audit.record(tx, actor, { action: "assistant.ask", entityType: "assistant" }),
    )

    const result = streamText({
      model: this.model,
      instructions: instructions(today(timeZone)),
      messages: await convertToModelMessages(forModel(history), {
        tools,
        ignoreIncompleteToolCalls: true,
      }),
      tools,
      toolApproval: Object.fromEntries(APPROVAL_TOOLS.map((name) => [name, "user-approval"])),
      experimental_toolApprovalSecret: this.approvalSecret,
      stopWhen: isStepCount(10),
      maxOutputTokens: 3000,
      abortSignal,
      onEnd: ({ totalUsage }) =>
        this.usage.record(actor.clinicId, month(timeZone), "chat", totalUsage),
      // The SDK's default handler console-logs the whole error, request body
      // (prompt, patient data) included. Logged without content below instead.
      onError: () => {},
      // No retention at the provider: answers are not stored for later turns.
      providerOptions: {
        openai: {
          store: false,
          ...tuning(this.env.ASSISTANT_MODEL, "low"),
          // Same rules + tools per role: route to the same prompt cache.
          promptCacheKey: `assistant-${actor.role}`,
        },
      },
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

  /** Today's appointments with what to know about each patient (no model call). */
  async briefing(actor: ClinicScopedActor): Promise<AssistantBriefing> {
    const clinic = await this.clinic(actor)
    return this.insights.briefing(actor, clinic.timezone)
  }

  /** A few sentences on one patient's visits, treatments and account (K-028). */
  async patientSummary(
    actor: ClinicScopedActor,
    patientId: string,
  ): Promise<AssistantPatientSummary> {
    const clinic = await this.clinic(actor)
    if (!this.lightModel) throw new ServiceUnavailableException({ code: "ASSISTANT_UNAVAILABLE" })
    if (!clinic.allowed) throw forbidden("FEATURE_DISABLED")
    if (!clinic.settings.aiAssistant) throw forbidden("ASSISTANT_DISABLED")
    await this.usage.assertAllowed(actor.clinicId, month(clinic.timezone))

    const facts = await this.insights.patientFacts(actor, patientId, clinic.timezone)
    await this.db.tx(actor, (tx) =>
      this.audit.record(tx, actor, {
        action: "assistant.summary",
        entityType: "patient",
        entityId: patientId,
        patientId,
      }),
    )
    try {
      const { text, totalUsage } = await generateText({
        model: this.lightModel,
        instructions: SUMMARY_RULES,
        prompt: JSON.stringify(facts),
        maxOutputTokens: 600,
        providerOptions: {
          openai: { store: false, ...tuning(this.env.ASSISTANT_LIGHT_MODEL, "low") },
        },
      })
      await this.usage.record(actor.clinicId, month(clinic.timezone), "summary", totalUsage)
      return { text: text.trim(), generatedAt: new Date().toISOString() }
    } catch (error) {
      // Class and status only: provider errors may echo the prompt.
      this.logger.error(
        JSON.stringify({
          error: error instanceof Error ? error.constructor.name : typeof error,
          status: (error as { statusCode?: number }).statusCode,
        }),
      )
      throw new ServiceUnavailableException({ code: "ASSISTANT_ERROR" })
    }
  }

  /**
   * Reads a lab document into values (K-052). The document itself goes to the
   * model (owner and animal names printed on it included, as with the chat);
   * the clinic's panels go as names and codes only. Nothing is stored.
   */
  async readLabDocument(
    actor: ClinicScopedActor,
    input: {
      patientId: string
      fileId: string
      document: { data: Buffer; mediaType: string }
      panels: { id: string; name: string; codes: string[] }[]
    },
  ): Promise<LabReading> {
    const clinic = await this.clinic(actor)
    if (!this.model) throw new ServiceUnavailableException({ code: "ASSISTANT_UNAVAILABLE" })
    if (!clinic.allowed) throw forbidden("FEATURE_DISABLED")
    if (!clinic.settings.aiAssistant) throw forbidden("ASSISTANT_DISABLED")
    await this.usage.assertAllowed(actor.clinicId, month(clinic.timezone))

    await this.db.tx(actor, (tx) =>
      this.audit.record(tx, actor, {
        action: "assistant.lab_read",
        entityType: "patient_file",
        entityId: input.fileId,
        patientId: input.patientId,
        meta: { mimeType: input.document.mediaType },
      }),
    )
    try {
      const { output, totalUsage } = await generateText({
        model: this.model,
        instructions: LAB_RULES,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: `Kliniğin panelleri: ${JSON.stringify(input.panels)}` },
              {
                type: "file",
                data: input.document.data,
                mediaType: input.document.mediaType,
                filename: input.document.mediaType === "application/pdf" ? "tahlil.pdf" : undefined,
              },
            ],
          },
        ],
        output: Output.object({ schema: labReadingSchema }),
        maxOutputTokens: 8000,
        providerOptions: {
          openai: { store: false, ...tuning(this.env.ASSISTANT_MODEL, "low") },
        },
      })
      await this.usage.record(actor.clinicId, month(clinic.timezone), "lab", totalUsage)
      return output
    } catch (error) {
      // Class and status only: provider errors may echo the document.
      this.logger.error(
        JSON.stringify({
          error: error instanceof Error ? error.constructor.name : typeof error,
          status: (error as { statusCode?: number }).statusCode,
        }),
      )
      throw new ServiceUnavailableException({ code: "LAB_READ_FAILED" })
    }
  }

  /** Clinic settings plus what the platform switched off (K-034). */
  private async clinic(actor: ClinicScopedActor) {
    const [c] = await this.db.tx(actor, (tx) =>
      tx
        .select({ timezone: clinics.timezone, settings: clinics.settings })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId)),
    )
    const { disabledFeatures } = await this.accounts.get(actor.clinicId)
    return {
      ...c!,
      allowed: !disabledFeatures.includes("assistant"),
      /** Permissions of switched-off modules: their tools are not offered. */
      blocked: new Set<string>(disabledFeatures.flatMap((f) => FEATURE_PERMISSIONS[f])),
    }
  }
}
