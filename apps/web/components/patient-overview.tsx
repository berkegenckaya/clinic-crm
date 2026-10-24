"use client"

import { useQuery } from "@tanstack/react-query"
import { ArrowRight, CalendarDays, ClipboardList, HeartPulse } from "lucide-react"
import Link from "next/link"
import { useAnamnesis } from "@/components/anamnesis/patient-anamnesis"
import { usePatientAppointments } from "@/components/patient-appointments"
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
import { api } from "@/lib/api"
import { anamnesisAlerts } from "@/lib/anamnesis"
import { formatDayTitle, STATUS_LABELS, timeOf, toDateParam, wall } from "@/lib/calendar"
import { formatMoney, itemLocation, itemNet, type TreatmentPlan } from "@/lib/clinical"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

// Summary cards for the patient's "Bilgiler" tab: the gist of every other tab,
// each with a link to the full tab.

function GoTo({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <CardAction>
      <Button variant="ghost" size="sm" onClick={onClick} className="text-muted-foreground">
        {label} <ArrowRight />
      </Button>
    </CardAction>
  )
}

export function AnamnesisOverview({
  patientId,
  onOpen,
}: {
  patientId: string
  onOpen: () => void
}) {
  const anamnesis = useAnamnesis(patientId)
  const record = anamnesis.data
  const alerts = record ? anamnesisAlerts(record.data) : []
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HeartPulse className="size-4 text-primary" /> Anamnez
        </CardTitle>
        <CardDescription>
          {anamnesis.isPending
            ? "…"
            : record
              ? `Güncelleme: ${formatDate(record.createdAt)}`
              : "Henüz alınmadı"}
        </CardDescription>
        <GoTo onClick={onOpen} label={record ? "Ayrıntı" : "Anamnez al"} />
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {anamnesis.isPending ? <Skeleton className="h-10" /> : null}
        {record ? (
          alerts.length ? (
            <div className="flex flex-wrap gap-1.5">
              {alerts.map((a) => (
                <Badge
                  key={a.label}
                  variant="outline"
                  className={cn(
                    "max-w-full truncate",
                    a.level === "danger"
                      ? "border-destructive/50 bg-destructive/10 text-destructive"
                      : "border-chart-3/50 text-chart-3",
                  )}
                >
                  {a.label}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">Dikkat gerektiren bir durum yok.</p>
          )
        ) : null}
        {record?.data.medications ? (
          <p>
            <span className="text-muted-foreground">İlaçlar: </span>
            {record.data.medications}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function TreatmentOverview({
  patientId,
  onOpen,
}: {
  patientId: string
  onOpen: () => void
}) {
  const plans = useQuery({
    queryKey: ["clinical", patientId, "plans"],
    queryFn: () => api.get<TreatmentPlan[]>(`/patients/${patientId}/treatment-plans`),
  })
  const items = (plans.data ?? []).flatMap((p) =>
    p.items.map((i) => ({ ...i, planStatus: p.status })),
  )
  const planned = items.filter((i) => i.status === "planned")
  const pending = planned.filter((i) => i.planStatus === "approved")
  const offer = planned.filter((i) => i.planStatus === "draft")
  const done = items
    .filter((i) => i.status === "done" && i.doneAt)
    .sort((a, b) => Date.parse(b.doneAt!) - Date.parse(a.doneAt!))
  const sum = (list: typeof items) => list.reduce((s, i) => s + itemNet(i), 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="size-4 text-primary" /> Tedavi
        </CardTitle>
        <CardDescription>{plans.data ? `${plans.data.length} plan` : "…"}</CardDescription>
        <GoTo onClick={onOpen} label="Diş şeması" />
      </CardHeader>
      <CardContent className="grid gap-4">
        {plans.isPending ? (
          <Skeleton className="h-24" />
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 sm:gap-3">
              {(
                [
                  ["Bekleyen", pending],
                  ["Teklif", offer],
                  ["Yapılan", done],
                ] as const
              ).map(([label, list]) => (
                <div key={label} className="grid min-w-0 gap-0.5 rounded-lg border p-2 sm:p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-semibold tabular-nums sm:text-base">
                    {formatMoney(sum(list))}
                  </dd>
                  <dd className="text-xs text-muted-foreground">{list.length} kalem</dd>
                </div>
              ))}
            </dl>
            {done.length ? (
              <div className="grid gap-1.5">
                <p className="text-xs font-medium text-muted-foreground">Son yapılanlar</p>
                <ul className="grid gap-1 text-sm">
                  {done.slice(0, 3).map((i) => (
                    <li key={i.id} className="flex items-baseline gap-2">
                      <span className="w-24 shrink-0 text-xs text-muted-foreground">
                        {formatDate(i.doneAt)}
                      </span>
                      <span className="w-14 shrink-0 font-medium tabular-nums">
                        {itemLocation(i)}
                      </span>
                      <span className="truncate">{i.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : pending.length || offer.length ? null : (
              <p className="text-sm text-muted-foreground">Henüz tedavi kaydı yok.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

export function AppointmentOverview({
  patientId,
  onOpen,
}: {
  patientId: string
  onOpen: () => void
}) {
  const { list, now } = usePatientAppointments(patientId)
  const all = list.data ?? []
  const next = all.find(
    (a) => (a.status === "scheduled" || a.status === "arrived") && Date.parse(a.startsAt) >= now,
  )
  const last = [...all]
    .reverse()
    .find((a) => Date.parse(a.startsAt) < now && a.status !== "cancelled")
  const noShows = all.filter((a) => a.status === "no_show").length

  const row = (label: string, a: (typeof all)[number] | undefined) => (
    <div className="grid gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {a ? (
        <Link
          href={`/appointments?view=day&date=${toDateParam(wall(a.startsAt))}`}
          className="hover:underline"
        >
          <span className="first-letter:uppercase">{formatDayTitle(wall(a.startsAt))}</span>{" "}
          <span className="tabular-nums">{timeOf(a.startsAt)}</span>
          <span className="block text-xs text-muted-foreground">
            {[a.title, a.doctorName, a.status !== "scheduled" ? STATUS_LABELS[a.status] : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </Link>
      ) : (
        <span>—</span>
      )}
    </div>
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4 text-primary" /> Randevular
        </CardTitle>
        <CardDescription>{list.data ? `${all.length} randevu` : "…"}</CardDescription>
        <GoTo onClick={onOpen} label="Tümü" />
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {list.isPending ? (
          <Skeleton className="h-16" />
        ) : (
          <>
            {row("Sıradaki", next)}
            {row("Son gelişi", last)}
            {noShows ? (
              <Badge variant="outline" className="w-fit border-chart-3/50 text-chart-3">
                {noShows} kez gelmedi
              </Badge>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}
