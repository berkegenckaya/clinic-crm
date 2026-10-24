"use client"

import { CalendarDays } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useVertical } from "@/components/vertical-provider"
import {
  formatDayTitle,
  isSameDay,
  STATUS_LABELS,
  STATUS_STYLES,
  timeOf,
  toDateParam,
  wall,
  wallNow,
} from "@/lib/calendar"
import { formatPhone } from "@/lib/format"
import type { Appointment, Unit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { appointmentLabel } from "@/lib/vet"

/** The calendar's range as a list, one section per day with appointments. */
export function AppointmentList({
  days,
  appointments,
  units,
  loading,
  selectedId,
  onSelect,
}: {
  days: Date[]
  appointments: Appointment[]
  units: Unit[]
  loading: boolean
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const vet = useVertical() === "vet"
  if (loading) return <Skeleton className="h-[60svh]" />

  const unitName = new Map(units.map((u) => [u.id, u.name]))
  const today = wallNow()
  const sections = days
    .map((d) => ({
      day: d,
      items: appointments
        .filter((a) => toDateParam(wall(a.startsAt)) === toDateParam(d))
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
    }))
    .filter((s) => s.items.length)

  if (!sections.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarDays />
          </EmptyMedia>
          <EmptyTitle>Randevu yok</EmptyTitle>
          <EmptyDescription>
            {days.length === 1 ? "Bu gün için randevu yok." : "Bu hafta için randevu yok."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {sections.map(({ day, items }) => (
        <Card key={toDateParam(day)} className="gap-0 overflow-hidden py-0">
          <div
            className={cn(
              "flex items-center justify-between border-b bg-muted/40 px-4 py-2.5 text-sm font-medium first-letter:uppercase",
              isSameDay(day, today) && "text-primary",
            )}
          >
            <span className="first-letter:uppercase">{formatDayTitle(day)}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {items.length} randevu
            </span>
          </div>
          <ul className="divide-y">
            {items.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onSelect(a.id)}
                  className={cn(
                    "flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left text-sm transition hover:bg-accent/50",
                    a.status === "cancelled" && "text-muted-foreground",
                    selectedId === a.id && "bg-accent/60",
                  )}
                >
                  <span
                    className={cn(
                      "w-24 shrink-0 rounded-sm border-l-4 py-0.5 pl-2 tabular-nums",
                      STATUS_STYLES[a.status],
                    )}
                  >
                    {timeOf(a.startsAt)}–{timeOf(a.endsAt)}
                  </span>
                  <span className="min-w-40 flex-1">
                    <span
                      className={cn(
                        "block truncate font-medium",
                        a.status === "cancelled" && "line-through",
                      )}
                    >
                      {appointmentLabel(a, vet)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[
                        a.patient.fileNo ? `#${a.patient.fileNo}` : null,
                        a.patient.phoneE164 ? formatPhone(a.patient.phoneE164) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="min-w-32 flex-1 truncate text-muted-foreground">
                    {[a.title, a.doctorName, unitName.get(a.unitId)].filter(Boolean).join(" · ")}
                  </span>
                  <Badge variant={a.status === "scheduled" ? "secondary" : "outline"}>
                    {STATUS_LABELS[a.status]}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  )
}
