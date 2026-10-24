"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRight, CalendarPlus, Check, Sparkles, Wallet } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"
import type { AssistantBriefing } from "@clinic/contracts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useVertical } from "@/components/vertical-provider"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { anamnesisAlerts } from "@/lib/anamnesis"
import { openAssistant, useAssistant } from "@/lib/assistant"
import { STATUS_LABELS, timeOf } from "@/lib/calendar"
import { formatMoney } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { patientLabel } from "@/lib/vet"

type Row = AssistantBriefing["appointments"][number]

/** Rows shown before "Tümünü göster". */
const FIRST_ROWS = 8
/** Medical warnings per row; the rest are counted. */
const MAX_ALERTS = 3

const DANGER = "border-destructive/50 bg-destructive/10 text-destructive"
const WARNING = "border-chart-3/50 text-chart-3"

/**
 * Dashboard "Günün brifingi" (K-028): today's patients with what to know
 * before each comes in — medical warnings, debt, overdue instalments,
 * treatments waiting. With the assistant on, a row hands the follow-up
 * (payment, next appointment) to it as a draft.
 */
export function BriefingCard() {
  const { ready } = useAssistant()
  const canCollect = useCan("finance.collect")
  const canBook = useCan("appointments.write")
  const [all, setAll] = useState(false)
  const briefing = useQuery({
    queryKey: ["appointments", "briefing"],
    queryFn: () => api.get<AssistantBriefing>("/assistant/briefing"),
    // Each load records who saw which medical history (KVKK): no focus refetch.
    refetchOnWindowFocus: false,
    staleTime: 5 * 60_000,
  })
  const data = briefing.data
  const rows = data?.appointments ?? []
  const withAlerts = rows.filter((r) => r.anamnesis && anamnesisAlerts(r.anamnesis).length).length
  const owing = rows.filter((r) => (r.balance ?? 0) > 0).length

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" /> Günün brifingi
        </CardTitle>
        <CardDescription>
          {!data
            ? "Yükleniyor…"
            : [
                `${formatNumber(data.counts.total)} randevu`,
                data.counts.done ? `${formatNumber(data.counts.done)} tamamlandı` : "",
                data.counts.noShow ? `${formatNumber(data.counts.noShow)} gelmedi` : "",
                withAlerts ? `${formatNumber(withAlerts)} hastada sağlık uyarısı` : "",
                owing ? `${formatNumber(owing)} hastanın borcu var` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link href="/appointments">
              Takvim <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {!data ? (
          <Skeleton className="h-24" />
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Bugün için randevu yok.</p>
        ) : (
          <>
            <ul className="divide-y">
              {(all ? rows : rows.slice(0, FIRST_ROWS)).map((r) => (
                <BriefingRow
                  key={r.id}
                  row={r}
                  collect={ready && canCollect && (r.balance ?? 0) > 0}
                  book={ready && canBook && (r.waitingItems ?? 0) > 0}
                  canMark={canBook}
                />
              ))}
            </ul>
            {rows.length > FIRST_ROWS ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-1 w-full text-muted-foreground"
                onClick={() => setAll(!all)}
              >
                {all ? "Daha az göster" : `Tümünü göster (${formatNumber(rows.length)})`}
              </Button>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function BriefingRow({
  row: r,
  collect,
  book,
  canMark,
}: {
  row: Row
  collect: boolean
  book: boolean
  canMark: boolean
}) {
  const queryClient = useQueryClient()
  // Reception marks the patient as here with one click (K-053).
  const arrive = useMutation({
    mutationFn: () =>
      api.patch<{ status: Row["status"]; version: number }>(`/appointments/${r.id}`, {
        status: "arrived",
        version: r.version,
      }),
    // Patch the row in place: refetching the briefing would log another
    // medical-history view for every patient on it (KVKK).
    onSuccess: (u) =>
      queryClient.setQueryData<AssistantBriefing>(
        ["appointments", "briefing"],
        (b) =>
          b && {
            ...b,
            appointments: b.appointments.map((x) =>
              x.id === r.id ? { ...x, status: u.status, version: u.version } : x,
            ),
          },
      ),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["appointments"],
        predicate: (q) => q.queryKey[1] !== "briefing",
      }),
  })
  const vet = useVertical() === "vet"
  // The assistant finds the patient by name; the row shows the animal + owner.
  const name = `${r.patient.firstName} ${r.patient.lastName}`
  const alerts = r.anamnesis ? anamnesisAlerts(r.anamnesis) : []
  const owes = (r.balance ?? 0) > 0
  const muted = r.status !== "scheduled" && r.status !== "arrived"
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2.5 text-sm">
      <span
        className={cn("w-24 shrink-0 font-medium tabular-nums", muted && "text-muted-foreground")}
      >
        {timeOf(r.startsAt)}–{timeOf(r.endsAt)}
      </span>
      <div className="grid min-w-0 flex-1 basis-48 gap-1.5">
        <Link href={`/patients/${r.patient.id}`} className="truncate hover:underline">
          {patientLabel(r.patient, vet)}
          {r.title ? <span className="text-muted-foreground"> · {r.title}</span> : null}
          {r.doctorName ? <span className="text-muted-foreground"> · {r.doctorName}</span> : null}
        </Link>
        {alerts.length || owes || r.overdue || r.waitingItems ? (
          <div className="flex flex-wrap gap-1.5">
            {alerts.slice(0, MAX_ALERTS).map((a) => (
              <Badge
                key={a.label}
                variant="outline"
                className={cn("max-w-full truncate", a.level === "danger" ? DANGER : WARNING)}
              >
                {a.label}
              </Badge>
            ))}
            {alerts.length > MAX_ALERTS ? (
              <Badge variant="outline" className={DANGER}>
                +{alerts.length - MAX_ALERTS} uyarı
              </Badge>
            ) : null}
            {r.overdue ? (
              <Badge variant="outline" className={DANGER}>
                {r.overdue.count} geciken taksit · {formatMoney(r.overdue.amount)}
              </Badge>
            ) : owes ? (
              <Badge variant="outline" className={WARNING}>
                Borç {formatMoney(r.balance!)}
              </Badge>
            ) : null}
            {r.waitingItems ? (
              <Badge variant="secondary">{r.waitingItems} bekleyen tedavi</Badge>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="ml-auto flex items-center gap-1">
        {collect ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            onClick={() => openAssistant(`${name} için tahsilat al: `)}
          >
            <Wallet /> Tahsilat
          </Button>
        ) : null}
        {book ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            onClick={() => openAssistant(`${name} için bekleyen tedaviye sonraki randevuyu ver: `)}
          >
            <CalendarPlus /> Randevu
          </Button>
        ) : null}
        {canMark && r.status === "scheduled" ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            disabled={arrive.isPending}
            onClick={() => arrive.mutate()}
          >
            <Check /> Geldi
          </Button>
        ) : (
          <Badge variant={r.status === "arrived" ? "secondary" : "outline"}>
            {STATUS_LABELS[r.status]}
          </Badge>
        )}
      </div>
    </li>
  )
}
