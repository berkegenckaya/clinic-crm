"use client"

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  renderMessage,
  SPECIES,
  type DueVaccination,
  type DueVaccinations,
  type DueWindow,
  type MessageChannel,
  type MessageRecord,
  type Species,
} from "@clinic/contracts"
import { CalendarPlus, MessageCircle, Package, Search, Send, Syringe } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import { ListPager } from "@/components/list-pager"
import { SendQueue } from "@/components/messaging/send-queue"
import { ReminderBadge } from "@/components/messaging/reminder-badge"
import { PageHeader } from "@/components/page-header"
import type { PickedPatient } from "@/components/patient-picker"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { SpeciesIcon } from "@/components/vet/species-icon"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatDateTime, formatPhone } from "@/lib/format"
import { ago, CHANNEL_LABELS, useRefreshMessages, useTemplates } from "@/lib/messaging"
import { cn } from "@/lib/utils"
import { dueText, SPECIES_LABELS } from "@/lib/vet"

const PAGE_SIZE = 25
const ALL = "all"
const WINDOWS: { value: DueWindow; label: string }[] = [
  { value: "overdue", label: "Gecikmiş" },
  { value: "week", label: "Bu hafta" },
  { value: "month", label: "30 gün" },
  { value: "remind_again", label: "Tekrar hatırlat" },
  { value: "all", label: "Tümü" },
]

/** The animal as the appointment dialog's patient. */
const asPatient = (r: DueVaccination): PickedPatient => ({
  id: r.patient.id,
  fileNo: r.patient.fileNo,
  firstName: r.patient.name,
  lastName: r.vars.soyad || r.owner?.name || "",
  phoneE164: r.owner?.phoneE164 ?? null,
  animal: r.patient.species ? { species: r.patient.species, breed: null } : null,
})

/** Aşılar (K-046): open due dates, from here a reminder or an appointment. */
export function VaccinationList() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const queryClient = useQueryClient()
  const canMessage = useCan("messages.send")
  const canBook = useCan("appointments.write")
  const [q, setQ] = useState(() => params.get("q") ?? "")
  const search = params.get("q") ?? ""
  const range = (WINDOWS.find((w) => w.value === params.get("pencere"))?.value ??
    "week") as DueWindow
  const species = (SPECIES as readonly string[]).includes(params.get("tur") ?? "")
    ? (params.get("tur") as Species)
    : null
  const page = Math.max(1, Number(params.get("sayfa")) || 1)
  const [booking, setBooking] = useState<DueVaccination | null>(null)
  const [queue, setQueue] = useState<MessageRecord[] | null>(null)
  const refreshMessages = useRefreshMessages()
  const templates = useTemplates()
  const template = templates.data?.find((t) => t.isActive && t.purpose === "vaccine_due")

  const setParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    const s = next.toString()
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false })
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim() !== search) setParams({ q: q.trim() || null, sayfa: null })
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text triggers it
  }, [q])

  const list = useQuery({
    queryKey: ["vaccinations", "due", range, search, species, page],
    queryFn: () =>
      api.get<DueVaccinations>(
        `/vaccinations/due${qs({ window: range, q: search, species: species ?? undefined, page, limit: PAGE_SIZE })}`,
      ),
    placeholderData: keepPreviousData,
  })
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const counts = list.data?.counts
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  async function remind(r: DueVaccination, channel: MessageChannel) {
    if (!template) return toast.error("Aşı hatırlatma şablonu yok (İletişim → Şablonlar).")
    try {
      const sent = await api.post<MessageRecord[]>("/messages", {
        purpose: "vaccine_due",
        channel,
        templateId: template.id,
        messages: [
          {
            patientId: r.patient.id,
            relatedId: r.id,
            body: renderMessage(template.body, r.vars),
          },
        ],
      })
      refreshMessages()
      queryClient.invalidateQueries({ queryKey: ["vaccinations", "due"] })
      setQueue(sent)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <>
      <PageHeader
        title="Aşılar"
        description="Zamanı gelen ve geciken aşılar. Bir doz yapılınca aynı aşının önceki hatırlatması kapanır."
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <ToggleGroup
            type="single"
            variant="outline"
            value={range}
            onValueChange={(v) => v && setParams({ pencere: v === "week" ? null : v, sayfa: null })}
          >
            {WINDOWS.map((w) => {
              const n = w.value === "all" ? null : counts?.[w.value]
              return (
                <ToggleGroupItem
                  key={w.value}
                  value={w.value}
                  className="gap-1.5 px-3 whitespace-nowrap"
                >
                  {w.label}
                  {n ? (
                    <Badge
                      variant="secondary"
                      className={cn(
                        "h-5 min-w-5 px-1.5 tabular-nums",
                        w.value === "overdue" && "bg-destructive/10 text-destructive",
                        w.value === "remind_again" && "bg-primary/10 text-primary",
                      )}
                    >
                      {n}
                    </Badge>
                  ) : null}
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
        </div>
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Hayvan ya da sahip ara…"
            aria-label="Hayvan ya da sahip ara"
            className="pl-8"
          />
        </div>
        <Select
          value={species ?? ALL}
          onValueChange={(v) => setParams({ tur: v === ALL ? null : v, sayfa: null })}
        >
          <SelectTrigger className="w-36" aria-label="Tür">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Tüm türler</SelectItem>
            {SPECIES.map((s) => (
              <SelectItem key={s} value={s}>
                {SPECIES_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {list.isError ? (
        <p className="text-sm text-destructive">{errorMessage(list.error)}</p>
      ) : list.isPending ? (
        <Skeleton className="h-72" />
      ) : rows.length ? (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Hayvan</TableHead>
                <TableHead className="hidden md:table-cell">Sahip</TableHead>
                <TableHead>Aşı</TableHead>
                <TableHead className="w-36">Tarih</TableHead>
                <TableHead className="w-10 pr-4 sm:w-56" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow
                  key={r.id}
                  className={cn(r.reminderState === "reminded" && "text-muted-foreground")}
                >
                  <TableCell className="pl-4">
                    <Link
                      href={`/patients/${r.patient.id}?tab=vaccines`}
                      className="flex items-center gap-2 font-medium hover:underline"
                    >
                      <SpeciesIcon species={r.patient.species} className="size-4 text-primary" />
                      {r.patient.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground md:hidden">
                      {r.owner?.name}
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {r.owner ? (
                      <>
                        <Link href={`/clients/${r.owner.id}`} className="hover:underline">
                          {r.owner.name}
                        </Link>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          {r.owner.phoneE164 ? formatPhone(r.owner.phoneE164) : "Telefon yok"}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {r.name}
                    {r.packageName ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Package className="size-3" /> {r.packageName}
                      </span>
                    ) : null}
                    <ReminderBadge
                      state={r.reminderState}
                      count={r.reminderCount}
                      lastAt={r.lastMessageAt}
                      className="mt-1 flex w-fit"
                    />
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatDate(r.nextDueOn)}
                    <span
                      className={cn(
                        "block text-xs",
                        r.daysLeft < 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {dueText(r.nextDueOn)}
                    </span>
                  </TableCell>
                  <TableCell className="pr-4">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {r.nextAppointmentAt ? (
                        <Badge variant="secondary" className="hidden font-normal sm:inline-flex">
                          Randevu {formatDateTime(r.nextAppointmentAt)}
                        </Badge>
                      ) : canBook ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          aria-label="Randevu ver"
                          onClick={() => setBooking(r)}
                        >
                          <CalendarPlus /> <span className="hidden sm:inline">Randevu ver</span>
                        </Button>
                      ) : null}
                      {canMessage ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8"
                              disabled={!r.owner?.phoneE164}
                              aria-label="Hatırlat"
                            >
                              <Send />
                              <span className="hidden sm:inline">
                                {r.lastMessageAt ? ago(r.lastMessageAt) : "Hatırlat"}
                              </span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {r.lastMessageAt ? (
                              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                                Son hatırlatma {ago(r.lastMessageAt)}
                              </p>
                            ) : null}
                            {(["whatsapp", "sms"] as const).map((ch) => (
                              <DropdownMenuItem key={ch} onSelect={() => void remind(r, ch)}>
                                <MessageCircle /> {CHANNEL_LABELS[ch]} ile hatırlat
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Syringe />
            </EmptyMedia>
            <EmptyTitle>Bu listede aşı yok</EmptyTitle>
            <EmptyDescription>
              {range === "remind_again"
                ? "Hatırlatma gönderilip randevu alınmayan aşılar, bekleme süresi dolunca burada görünür."
                : "Aşı yapılan hayvanların sonraki dozları tarihi gelince burada görünür."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {list.isSuccess && total > 0 ? (
        <ListPager
          page={Math.min(page, pages) - 1}
          pages={pages}
          total={total}
          size={PAGE_SIZE}
          setPage={(p) => {
            setParams({ sayfa: p > 0 ? String(p + 1) : null })
            window.scrollTo({ top: 0 })
          }}
          label="aşı"
          className="pt-0"
        />
      ) : null}

      {booking ? (
        <BookAppointmentDialog
          patient={asPatient(booking)}
          onClose={() => {
            setBooking(null)
            queryClient.invalidateQueries({ queryKey: ["vaccinations", "due"] })
          }}
        />
      ) : null}
      {queue ? <SendQueue messages={queue} onClose={() => setQueue(null)} /> : null}
    </>
  )
}
