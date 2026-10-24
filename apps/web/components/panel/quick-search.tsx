"use client"

import { useQuery } from "@tanstack/react-query"
import { CalendarPlus, Search, Sparkles, Wallet } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState, useSyncExternalStore } from "react"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import { PaymentDialog } from "@/components/finance/payment-dialogs"
import type { PickedPatient } from "@/components/patient-picker"
import { patientLabel } from "@/lib/vet"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useVertical } from "@/components/vertical-provider"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { openAssistant, useAssistantStatus } from "@/lib/assistant"
import { formatPhone } from "@/lib/format"
import type { Page, PatientListItem } from "@/lib/types"

/** "⌘K" on Apple devices, "Ctrl K" elsewhere. */
const shortcutLabel = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K")
const noop = () => () => {}

/**
 * Top-bar patient search on every panel page, also on ⌘K / Ctrl+K (K-053):
 * name, phone or file no (vet: animal or owner). Enter opens the card; the
 * row buttons book an appointment or take a payment without leaving the page.
 * The assistant (K-028's ⌘K) is the last row, with what was typed as a draft.
 */
export function QuickSearch() {
  const router = useRouter()
  const vet = useVertical() === "vet"
  const canRead = useCan("patients.read")
  const canBook = useCan("appointments.write")
  const canFinance = useCan("finance.collect")
  const assistant = useAssistantStatus()
  const assistantReady = !!assistant.data?.enabled && !!assistant.data.configured
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [search, setSearch] = useState("")
  const [action, setAction] = useState<{ kind: "book" | "pay"; patient: PickedPatient } | null>(
    null,
  )
  // Client only: the server render has no user agent.
  const kbd = useSyncExternalStore(noop, shortcutLabel, () => "")

  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 200)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    if (!canRead && !assistantReady) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      e.preventDefault()
      setOpen((o) => !o)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [canRead, assistantReady])

  const results = useQuery({
    queryKey: ["patients", "list", search, 8],
    queryFn: () => api.get<Page<PatientListItem>>(`/patients${qs({ q: search, limit: 8 })}`),
    enabled: open && canRead && !!search,
  })

  if (!canRead && !assistantReady) return null

  const close = () => {
    setOpen(false)
    setQ("")
    setSearch("")
  }
  const act = (kind: "book" | "pay", patient: PickedPatient) => {
    close()
    setAction({ kind, patient })
  }
  const placeholder = canRead
    ? vet
      ? "Hayvan, sahip, telefon veya dosya no…"
      : "Ad, telefon veya dosya no…"
    : "Asistana sorun…"
  const items = search ? results.data?.items : undefined

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label="Hasta ara"
        aria-keyshortcuts="Meta+K Control+K"
        className="h-8 w-56 justify-start gap-2 px-2.5 font-normal text-muted-foreground max-md:size-8 max-md:w-auto max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:shadow-none max-md:justify-center lg:w-72"
      >
        <Search />
        <span className="flex-1 text-left max-md:hidden">{vet ? "Hayvan ara…" : "Hasta ara…"}</span>
        {kbd ? (
          <kbd className="rounded border bg-muted px-1.5 font-mono text-[10px] max-md:hidden">
            {kbd}
          </kbd>
        ) : null}
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={(o) => (o ? setOpen(true) : close())}
        title="Hızlı arama"
        description={placeholder}
        className="sm:max-w-xl"
      >
        <Command shouldFilter={false}>
          <CommandInput placeholder={placeholder} value={q} onValueChange={setQ} />
          <CommandList className="max-h-[min(420px,60svh)]">
            {canRead && !search ? (
              <p className="px-3 py-5 text-center text-sm text-muted-foreground">
                {vet
                  ? "Hayvan veya sahip adı, telefon ya da dosya no (#12) yazın."
                  : "Ad, soyad, telefon ya da dosya no (#12) yazın."}
              </p>
            ) : null}
            {canRead && search && results.isFetching && !results.data ? (
              <div className="flex justify-center py-6">
                <Spinner className="text-muted-foreground" />
              </div>
            ) : null}
            {canRead && search && results.data?.items.length === 0 ? (
              <p className="py-5 text-center text-sm text-muted-foreground">
                {vet ? "Hayvan bulunamadı." : "Hasta bulunamadı."}
              </p>
            ) : null}
            {items?.length ? (
              <CommandGroup heading={vet ? "Hayvanlar" : "Hastalar"}>
                {items.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={p.id}
                    onSelect={() => {
                      close()
                      router.push(`/patients/${p.id}`)
                    }}
                  >
                    <div className="grid min-w-0 flex-1">
                      <span className="truncate">{patientLabel(p, vet)}</span>
                      <span className="text-xs text-muted-foreground">
                        #{p.fileNo}
                        {p.phoneE164 ? ` · ${formatPhone(p.phoneE164)}` : ""}
                      </span>
                    </div>
                    {canBook ? (
                      <RowAction label="Randevu ver" onClick={() => act("book", p)}>
                        <CalendarPlus />
                      </RowAction>
                    ) : null}
                    {canFinance ? (
                      <RowAction label="Tahsilat al" onClick={() => act("pay", p)}>
                        <Wallet />
                      </RowAction>
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {assistantReady ? (
              <>
                {canRead ? <CommandSeparator /> : null}
                <CommandGroup forceMount>
                  <CommandItem
                    value="__assistant"
                    forceMount
                    onSelect={() => {
                      const text = q.trim()
                      close()
                      openAssistant(text)
                    }}
                  >
                    <Sparkles className="text-primary" />
                    <span className="truncate">
                      {q.trim() ? `Asistana sor: “${q.trim()}”` : "Asistanı aç"}
                    </span>
                  </CommandItem>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>

      {action?.kind === "book" ? (
        <BookAppointmentDialog patient={action.patient} onClose={() => setAction(null)} />
      ) : null}
      {action?.kind === "pay" ? (
        <PaymentDialog
          patientId={action.patient.id}
          patientName={patientLabel(action.patient, vet)}
          open
          onOpenChange={(o) => !o && setAction(null)}
        />
      ) : null}
    </>
  )
}

/** Icon button inside a result row; does not open the card. */
function RowAction({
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
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className="size-8 text-muted-foreground hover:text-foreground"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
