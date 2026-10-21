"use client"

import { Chat } from "@ai-sdk/react"
import { useQuery } from "@tanstack/react-query"
import { useSyncExternalStore } from "react"
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai"
import type {
  AssistantAccount,
  AssistantActionsInput,
  AssistantActionsResult,
  AssistantAnamnesis,
  AssistantCatalog,
  AssistantChart,
  AssistantContext,
  AssistantMessageMetadata,
  AssistantFreeSlots,
  AssistantNotifications,
  AssistantPayments,
  AssistantResources,
  AssistantAppointments,
  AssistantDebtors,
  AssistantFinanceSummary,
  AssistantInstallments,
  AssistantPatientCard,
  AssistantPatients,
  AssistantStatus,
  AssistantTreatments,
  AssistantWaitingTreatments,
  AssistantReport,
  AssistantStock,
  Permission,
} from "@clinic/contracts"
import { api, ApiError, cookie, refreshSession, SHOWCASE } from "./api"
import { errorMessage } from "./errors"
import { useMe } from "@/hooks/use-me"

type Tools = {
  findPatients: { input: { query: string }; output: AssistantPatients }
  showPatient: { input: { patientId: string }; output: AssistantPatientCard }
  listAppointments: {
    input: { from: string; to?: string; patientId?: string }
    output: AssistantAppointments
  }
  listDebtors: { input: Record<string, never>; output: AssistantDebtors }
  patientTreatments: { input: { patientId: string }; output: AssistantTreatments }
  patientAccount: { input: { patientId: string }; output: AssistantAccount }
  listInstallments: { input: { range: string }; output: AssistantInstallments }
  financeSummary: { input: { from: string; to: string }; output: AssistantFinanceSummary }
  listStock: { input: { query?: string; lowOnly?: boolean }; output: AssistantStock }
  clinicReport: {
    input: { report: string; from: string; to: string }
    output: AssistantReport
  }
  waitingTreatments: { input: Record<string, never>; output: AssistantWaitingTreatments }
  findFreeSlots: {
    input: { date: string; durationMinutes?: number; doctorId?: string }
    output: AssistantFreeSlots
  }
  patientAnamnesis: { input: { patientId: string }; output: AssistantAnamnesis }
  patientChart: { input: { patientId: string }; output: AssistantChart }
  listPayments: { input: { from: string; to: string }; output: AssistantPayments }
  listNotifications: { input: Record<string, never>; output: AssistantNotifications }
  clinicResources: { input: Record<string, never>; output: AssistantResources }
  searchCatalog: { input: { query: string }; output: AssistantCatalog }
  openPage: {
    input: Record<string, string | undefined>
    output: { href: string; print: boolean; doc: string | null }
  }
  runActions: { input: AssistantActionsInput; output: AssistantActionsResult }
}

export type AssistantMessage = UIMessage<AssistantMessageMetadata, Record<string, never>, Tools>
export type AssistantPart = AssistantMessage["parts"][number]

export function useAssistantStatus() {
  return useQuery({
    queryKey: ["assistant-status"],
    queryFn: () => api.get<AssistantStatus>("/assistant/status"),
    // Switched off by the platform (K-034) counts as off everywhere in the panel.
    select: (s) => ({ ...s, enabled: s.enabled && s.allowed }),
    staleTime: 5 * 60_000,
  })
}

/** Same session handling as lib/api: CSRF header, one silent refresh on 401. */
const chatFetch: typeof fetch = async (input, init) => {
  if (SHOWCASE) return showcaseReply()
  const send = () =>
    fetch(input, {
      ...init,
      headers: {
        ...(init?.headers as Record<string, string>),
        "x-csrf-token": cookie("csrf") ?? "",
      },
    })
  const res = await send()
  return res.status === 401 && (await refreshSession()) ? send() : res
}

/** The showcase has no model behind it (K-047): one fixed answer, streamed like a real one. */
function showcaseReply() {
  const text =
    "Bu bir önizleme. Canlı sistemde asistan kliniğinizin verisiyle yanıt verir: bugünkü randevular, borçlu hastalar, boş saatler, aylık tahsilat… İsterseniz randevu ve tahsilat kaydını da sizin onayınızla yapar."
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ type: "text-start", id: "showcase" })
        writer.write({ type: "text-delta", id: "showcase", delta: text })
        writer.write({ type: "text-end", id: "showcase" })
      },
    }),
  })
}

// The panel page the member is on (set by the widget), sent with each question
// so "this patient" works on a patient card. Ids only, never names.
let pageContext: AssistantContext | undefined

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Metadata stamped on a question: the page it was asked from (K-029). */
export const pageMetadata = (): AssistantMessageMetadata =>
  pageContext ? { context: pageContext } : undefined

export function setAssistantPage(pathname: string, search: URLSearchParams) {
  const patientId = /^\/patients\/([^/]+)/.exec(pathname)?.[1]
  const date =
    pathname.startsWith("/appointments") && search.get("view") === "day" ? search.get("date") : null
  pageContext = {
    path: pathname.slice(0, 200),
    patientId: patientId && UUID.test(patientId) ? patientId : undefined,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
  }
}

// Requests to open the assistant (⌘K, "Asistana sor" buttons), with an
// optional draft the member finishes and sends. Only a question the member
// typed elsewhere (Raporlar → "AI'a sor") is sent right away (`send`).
let pendingDraft: { text: string; send: boolean } | null = null
const openListeners = new Set<() => void>()

export function openAssistant(text = "", send = false) {
  pendingDraft = { text, send: send && !!text.trim() }
  openListeners.forEach((l) => l())
}

export function onAssistantOpen(listener: () => void) {
  openListeners.add(listener)
  return () => void openListeners.delete(listener)
}

/** The draft waiting for the composer; taken once. */
export function takeAssistantDraft() {
  const draft = pendingDraft
  pendingDraft = null
  return draft
}

// One conversation per member and clinic, shared by the widget and the
// /assistant page. It lives only in memory: a reload starts a new chat.
let current: { key: string; chat: Chat<AssistantMessage> } | null = null
const listeners = new Set<() => void>()

function chatFor(key: string): Chat<AssistantMessage> {
  if (current?.key !== key)
    current = {
      key,
      chat: new Chat<AssistantMessage>({
        transport: new DefaultChatTransport({
          api: "/api/v1/assistant/chat",
          fetch: chatFetch,
        }),
        // After "Onayla" / "Vazgeç" the server runs (or skips) the tool and answers.
        sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
      }),
    }
  return current.chat
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Request errors carry the API's JSON body; stream errors carry the code itself. */
export function assistantError(error: Error): string {
  let code = error.message
  try {
    code = (JSON.parse(error.message) as { code?: string }).code ?? code
  } catch {
    // not JSON: already a code
  }
  return errorMessage(new ApiError(0, code))
}

type Suggestion = { text: string; permission: Permission }

/** Example questions, only for data the member's role can see. */
export const SUGGESTIONS: Suggestion[] = [
  { text: "Bugün kimlerin randevusu var?", permission: "appointments.read" },
  { text: "Borçlu hastalar kimler?", permission: "finance.read" },
  { text: "Yarın için boş saat var mı?", permission: "appointments.read" },
  { text: "Bu hafta vadesi gelen taksitler", permission: "finance.read" },
  { text: "Tedavisi bekleyen hastalar", permission: "clinical.read" },
  { text: "Bu ay ne kadar tahsilat yaptık?", permission: "finance.read" },
  { text: "Bu ay geçen aya göre nasıl gidiyoruz?", permission: "reports.view" },
]

/** On a patient card the questions are about that patient. */
const PATIENT_SUGGESTIONS: Suggestion[] = [
  { text: "Bu hastanın borcu var mı?", permission: "finance.collect" },
  { text: "Hangi tedaviler yapıldı, ne bekliyor?", permission: "clinical.read" },
  { text: "Sıradaki randevusu ne zaman?", permission: "appointments.read" },
  { text: "Bu hastaya randevu ver", permission: "appointments.write" },
]

export const startSuggestions = (patientPage: boolean) =>
  patientPage ? [...PATIENT_SUGGESTIONS, ...SUGGESTIONS.slice(0, 2)] : SUGGESTIONS

const PATIENT_TOOLS = new Set([
  "showPatient",
  "patientTreatments",
  "patientAccount",
  "patientAnamnesis",
  "patientChart",
])

/**
 * Next questions after an answer, from the tools it used (no model call).
 * About one patient → that patient's other views; about a list → related lists.
 */
export function followUps(message: AssistantMessage, permissions: Permission[]): string[] {
  const used = message.parts
    .filter((p) => p.type.startsWith("tool-") && "state" in p && p.state === "output-available")
    .map((p) => p.type.slice(5))
  const last = message.parts.findLast((p) => p.type.startsWith("tool-"))
  const onePatient =
    used.some((t) => PATIENT_TOOLS.has(t)) ||
    (last?.type === "tool-findPatients" &&
      last.state === "output-available" &&
      last.output.patients.length === 1) ||
    (last?.type === "tool-listAppointments" &&
      last.state === "output-available" &&
      (!!last.output.patient || last.output.appointments.length === 1))

  const out: Suggestion[] = onePatient
    ? ([
        { text: "Borcu var mı?", permission: "finance.collect" },
        { text: "Hangi tedaviler yapıldı?", permission: "clinical.read" },
        { text: "Sıradaki randevusu ne zaman?", permission: "appointments.read" },
        { text: "Telefonu ne?", permission: "patients.read" },
        { text: "Randevu ver", permission: "appointments.write" },
      ].filter(
        (s) =>
          !(
            (s.text === "Borcu var mı?" && used.includes("patientAccount")) ||
            (s.text === "Hangi tedaviler yapıldı?" && used.includes("patientTreatments")) ||
            (s.text === "Telefonu ne?" && used.includes("showPatient")) ||
            (s.text === "Randevu ver" && used.includes("runActions"))
          ),
      ) as Suggestion[])
    : used.includes("listDebtors")
      ? [
          { text: "Geciken taksitler hangileri?", permission: "finance.read" },
          { text: "Bu ay ne kadar tahsilat yaptık?", permission: "finance.read" },
        ]
      : used.includes("listInstallments")
        ? [
            { text: "Borçlu hastalar kimler?", permission: "finance.read" },
            { text: "Bu ay ne kadar tahsilat yaptık?", permission: "finance.read" },
          ]
        : used.includes("listAppointments")
          ? [
              { text: "Yarın kimler var?", permission: "appointments.read" },
              { text: "Bugün boş saat var mı?", permission: "appointments.read" },
            ]
          : used.includes("clinicReport")
            ? [
                { text: "Önceki döneme göre ne değişti?", permission: "reports.view" },
                { text: "Hekimlere göre dağılımı nasıl?", permission: "reports.view" },
              ]
            : used.includes("financeSummary")
              ? [
                  { text: "Geçen ay ne kadar tahsilat yaptık?", permission: "finance.read" },
                  { text: "Borçlu hastalar kimler?", permission: "finance.read" },
                ]
              : used.includes("waitingTreatments")
                ? [{ text: "Yarın için boş saat var mı?", permission: "appointments.read" }]
                : []
  return out
    .filter((s) => permissions.includes(s.permission))
    .slice(0, 3)
    .map((s) => s.text)
}

/**
 * The member's conversation and whether the assistant can be used here.
 * `reset` starts a new chat everywhere (widget and page).
 */
export function useAssistant() {
  const me = useMe().data
  const status = useAssistantStatus()
  const key = `${me?.user.id}:${me?.currentClinicId}`
  const snapshot = () => chatFor(key)
  const chat = useSyncExternalStore(subscribe, snapshot, snapshot)
  return {
    chat,
    reset: () => {
      void current?.chat.stop()
      current = null
      listeners.forEach((l) => l())
    },
    status: status.data,
    ready: !!status.data?.enabled && !!status.data.configured,
  }
}
