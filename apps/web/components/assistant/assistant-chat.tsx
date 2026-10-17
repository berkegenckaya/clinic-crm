"use client"

import { useChat, type Chat } from "@ai-sdk/react"
import { ArrowUp, Sparkles, Square } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { useMe } from "@/hooks/use-me"
import {
  assistantError,
  followUps,
  onAssistantOpen,
  pageMetadata,
  startSuggestions,
  takeAssistantDraft,
  type AssistantMessage,
} from "@/lib/assistant"
import { cn } from "@/lib/utils"
import { ChatLabels } from "./action-plan"
import { ChatActionsProvider } from "./chat-actions"
import { ToolPart } from "./tool-cards"

/** Message list + composer. The same Chat instance backs the widget and the page. */
export function AssistantChat({
  chat,
  className,
  patientPage = false,
}: {
  chat: Chat<AssistantMessage>
  className?: string
  /** Opened on a patient card: start with questions about that patient. */
  patientPage?: boolean
}) {
  const { messages, sendMessage, status, stop, error, clearError, addToolApprovalResponse } =
    useChat({ chat })
  const [input, setInput] = useState("")
  const bottom = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const permissions = useMe().data?.permissions ?? []
  const busy = status === "submitted" || status === "streaming"

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" })
  }, [messages, status])

  // Opened with ⌘K or an "Asistana sor" button: put the draft in the box
  // with the cursor at its end, ready to finish and send.
  useEffect(() => {
    const apply = () => {
      const draft = takeAssistantDraft()
      if (!draft) return
      if (draft.send) {
        if (chat.status !== "submitted" && chat.status !== "streaming")
          void chat.sendMessage({ text: draft.text.trim(), metadata: pageMetadata() })
        return
      }
      if (draft.text) setInput(draft.text)
      requestAnimationFrame(() => {
        const el = box.current
        el?.focus()
        el?.setSelectionRange(el.value.length, el.value.length)
      })
    }
    apply()
    return onAssistantOpen(apply)
  }, [chat])

  const send = (text: string) => {
    const t = text.trim()
    if (!t || busy) return
    if (error) clearError()
    void sendMessage({ text: t, metadata: pageMetadata() })
    setInput("")
  }

  const last = messages.at(-1)
  const next = !busy && !error && last?.role === "assistant" ? followUps(last, permissions) : []

  return (
    <ChatActionsProvider
      ask={send}
      respond={(id, approved) => void addToolApprovalResponse({ id, approved })}
      busy={busy}
    >
      <div className={cn("flex min-h-0 flex-col", className)}>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Sparkles className="size-5" />
              </div>
              <div className="grid gap-1">
                <p className="font-medium">Size nasıl yardımcı olabilirim?</p>
                <p className="text-sm text-muted-foreground">
                  Randevu, hasta, tedavi ve finans sorularını cevaplar; onayınızla hasta, randevu,
                  tedavi, anamnez ve tahsilat kayıtlarını yapar. Birden çok işlemi tek mesajda
                  isteyebilirsiniz.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {startSuggestions(patientPage)
                  .filter((s) => permissions.includes(s.permission))
                  .map((s) => (
                    <Button
                      key={s.text}
                      variant="outline"
                      size="sm"
                      className="h-auto rounded-full py-1.5 font-normal whitespace-normal"
                      onClick={() => send(s.text)}
                    >
                      {s.text}
                    </Button>
                  ))}
              </div>
            </div>
          ) : (
            <ChatLabels messages={messages}>
              <div className="grid gap-4">
                {messages.map((m) =>
                  m.role === "user" ? (
                    <div key={m.id} className="flex justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                        {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                      </p>
                    </div>
                  ) : (
                    <div key={m.id} className="grid gap-2">
                      {m.parts.map((p, i) =>
                        p.type === "text" ? (
                          p.text ? (
                            <p key={i} className="text-sm leading-relaxed whitespace-pre-wrap">
                              {p.text}
                            </p>
                          ) : null
                        ) : (
                          <ToolPart key={i} part={p} />
                        ),
                      )}
                    </div>
                  ),
                )}
                {next.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {next.map((text) => (
                      <Button
                        key={text}
                        variant="outline"
                        size="sm"
                        className="h-7 rounded-full font-normal"
                        onClick={() => send(text)}
                      >
                        {text}
                      </Button>
                    ))}
                  </div>
                ) : null}
                {status === "submitted" ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Sparkles className="size-4 animate-pulse" /> Düşünüyor…
                  </p>
                ) : null}
                {error ? (
                  <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {assistantError(error)}
                  </p>
                ) : null}
              </div>
            </ChatLabels>
          )}
          <div ref={bottom} />
        </div>

        <form
          className="border-t p-3"
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
        >
          <InputGroup>
            <InputGroupTextarea
              ref={box}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send(input)
                }
              }}
              placeholder="Bir şey sorun…"
              aria-label="Asistana soru"
              rows={1}
              maxLength={1000}
              className="max-h-32 min-h-10"
            />
            <InputGroupAddon align="inline-end">
              {busy ? (
                <InputGroupButton
                  size="icon-sm"
                  variant="default"
                  className="rounded-full"
                  aria-label="Durdur"
                  onClick={() => void stop()}
                >
                  <Square className="fill-current" />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  type="submit"
                  size="icon-sm"
                  variant="default"
                  className="rounded-full"
                  aria-label="Gönder"
                  disabled={!input.trim()}
                >
                  <ArrowUp />
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Yapay zekâ yanılabilir; kartlardaki veriler kliniğin kayıtlarından gelir. Sohbet
            kaydedilmez.
          </p>
        </form>
      </div>
    </ChatActionsProvider>
  )
}
