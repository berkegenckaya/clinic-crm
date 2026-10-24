"use client"

import { Maximize2, SquarePen, Sparkles, X } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { onAssistantOpen, openAssistant, setAssistantPage, useAssistant } from "@/lib/assistant"
import { cn } from "@/lib/utils"
import { AssistantChat } from "./assistant-chat"

/** Floating assistant in the bottom-right corner of every panel page (K-026). */
export function AssistantWidget() {
  const pathname = usePathname()
  const search = useSearchParams()
  const router = useRouter()
  const { chat, reset, ready } = useAssistant()
  const [open, setOpen] = useState(false)

  // Questions carry the open page (patient id, calendar day) as context.
  useEffect(() => setAssistantPage(pathname, new URLSearchParams(search)), [pathname, search])

  // ⌘K / Ctrl+K now opens the quick search; its last row opens the assistant (K-053).
  const onAssistantPage = pathname.startsWith("/assistant")
  useEffect(() => onAssistantOpen(() => !onAssistantPage && setOpen(true)), [onAssistantPage])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  if (!ready || onAssistantPage) return null

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="AI asistan"
          className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-background sm:inset-auto sm:right-4 sm:bottom-20 sm:h-[min(640px,calc(100svh-7rem))] sm:w-[420px] sm:rounded-xl sm:border sm:shadow-2xl"
        >
          <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
            <Sparkles className="size-4 text-primary" />
            <span className="flex-1 text-sm font-medium">Asistan</span>
            <HeaderButton label="Yeni sohbet" onClick={reset}>
              <SquarePen />
            </HeaderButton>
            <HeaderButton
              label="Tam ekran aç"
              onClick={() => {
                setOpen(false)
                router.push("/assistant")
              }}
            >
              <Maximize2 />
            </HeaderButton>
            <HeaderButton label="Kapat" onClick={() => setOpen(false)}>
              <X />
            </HeaderButton>
          </div>
          <AssistantChat
            chat={chat}
            className="flex-1"
            patientPage={/^\/patients\/[0-9a-f-]{36}/.test(pathname)}
          />
        </div>
      ) : null}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            aria-label={open ? "Asistanı kapat" : "Asistanı aç"}
            onClick={() => (open ? setOpen(false) : openAssistant())}
            className={cn(
              "fixed right-4 bottom-4 z-40 size-12 rounded-full shadow-lg",
              open && "max-sm:hidden",
            )}
          >
            {open ? <X className="size-5" /> : <Sparkles className="size-5" />}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="left">Asistan</TooltipContent>
      </Tooltip>
    </>
  )
}

function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
