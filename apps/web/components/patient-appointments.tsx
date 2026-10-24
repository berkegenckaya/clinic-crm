"use client"

import { useQuery } from "@tanstack/react-query"
import { CalendarDays, CalendarPlus } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import type { PickedPatient } from "@/components/patient-picker"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { addDays, formatDayTitle, STATUS_LABELS, timeOf, toDateParam, wall } from "@/lib/calendar"
import type { Appointment } from "@/lib/types"
import { cn } from "@/lib/utils"

/** One patient's appointments: two years back, one year ahead (oldest first). */
export function usePatientAppointments(patientId: string, enabled = true) {
  const [now] = useState(() => Date.now())
  const today = new Date(now)
  const from = addDays(today, -730).toISOString().slice(0, 10)
  const to = addDays(today, 365).toISOString().slice(0, 10)
  const list = useQuery({
    queryKey: ["appointments", "patient", patientId],
    queryFn: () =>
      api.get<Appointment[]>(
        `/appointments${qs({ patientId, from: `${from}T00:00:00Z`, to: `${to}T00:00:00Z` })}`,
      ),
    enabled,
  })
  return { list, now }
}

/** The list, newest first; empty, it offers "Randevu ver" for `patient`. */
export function PatientAppointments({
  patientId,
  patient,
}: {
  patientId: string
  patient?: PickedPatient
}) {
  const { list, now } = usePatientAppointments(patientId)
  const canBook = useCan("appointments.write")
  const [booking, setBooking] = useState(false)

  if (list.isPending) return <Skeleton className="h-32" />
  if (!list.data?.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarDays />
          </EmptyMedia>
          <EmptyTitle>Randevu yok</EmptyTitle>
          <EmptyDescription>Bu hastanın kayıtlı randevusu bulunmuyor.</EmptyDescription>
        </EmptyHeader>
        {patient && canBook ? (
          <EmptyContent>
            <Button onClick={() => setBooking(true)}>
              <CalendarPlus /> Randevu ver
            </Button>
          </EmptyContent>
        ) : null}
        {booking && patient ? (
          <BookAppointmentDialog patient={patient} onClose={() => setBooking(false)} />
        ) : null}
      </Empty>
    )
  }

  return (
    <ul className="divide-y">
      {[...list.data].reverse().map((a) => {
        const d = wall(a.startsAt)
        return (
          <li key={a.id}>
            <Link
              href={`/appointments?view=day&date=${toDateParam(d)}`}
              className={cn(
                "-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 text-sm transition hover:bg-accent/50",
                Date.parse(a.endsAt) < now && "text-muted-foreground",
              )}
            >
              <span className="w-56 first-letter:uppercase">{formatDayTitle(d)}</span>
              <span className="tabular-nums">
                {timeOf(a.startsAt)}–{timeOf(a.endsAt)}
              </span>
              <span className="flex-1 truncate">
                {[a.title, a.doctorName].filter(Boolean).join(" · ")}
              </span>
              <Badge variant={a.status === "scheduled" ? "secondary" : "outline"}>
                {STATUS_LABELS[a.status]}
              </Badge>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
