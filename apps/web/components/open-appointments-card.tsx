"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, ClipboardCheck, X } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useVertical } from "@/components/vertical-provider"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatDayMonth, STATUS_LABELS, timeOf, wall } from "@/lib/calendar"
import { errorMessage } from "@/lib/errors"
import type { Appointment, AppointmentStatus } from "@/lib/types"
import { appointmentLabel } from "@/lib/vet"

const SHOWN = 8

/**
 * Dashboard (K-053): past appointments nobody marked as attended or missed.
 * One click closes each, so no-show lists and reports stay right. Hidden when empty.
 */
export function OpenAppointmentsCard() {
  const queryClient = useQueryClient()
  const canWrite = useCan("appointments.write")
  const vet = useVertical() === "vet"
  const open = useQuery({
    queryKey: ["appointments", "open"],
    queryFn: () => api.get<Appointment[]>("/appointments/open"),
  })
  const mark = useMutation({
    mutationFn: ({ a, status }: { a: Appointment; status: AppointmentStatus }) =>
      api.patch<Appointment>(`/appointments/${a.id}`, { status, version: a.version }),
    onSuccess: (u) => toast.success(`${u.patient.firstName}: ${STATUS_LABELS[u.status]}`),
    onError: (e) => toast.error(errorMessage(e)),
    // Not the briefing: its reload logs medical-history views (KVKK).
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["appointments"],
        predicate: (q) => q.queryKey[1] !== "briefing",
      }),
  })

  const rows = open.data ?? []
  if (!rows.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="size-4 text-primary" /> Açık kalan randevular
        </CardTitle>
        <CardDescription>
          {rows.length} geçmiş randevu için hastanın gelip gelmediği işaretlenmedi.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {rows.slice(0, SHOWN).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <Link
                href={`/patients/${a.patientId}`}
                className="grid min-w-0 flex-1 basis-56 gap-0.5 text-sm hover:underline"
              >
                <span className="truncate font-medium">{appointmentLabel(a, vet)}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {[
                    `${formatDayMonth(wall(a.startsAt))} ${timeOf(a.startsAt)}`,
                    a.title,
                    a.doctorName,
                    a.status === "arrived" ? "Geldi" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Link>
              {canWrite ? (
                <span className="ml-auto flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={mark.isPending}
                    onClick={() => mark.mutate({ a, status: "completed" })}
                  >
                    <Check className="text-chart-2" /> Geldi
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={mark.isPending}
                    onClick={() => mark.mutate({ a, status: "no_show" })}
                  >
                    <X className="text-destructive" /> Gelmedi
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {rows.length > SHOWN ? (
          <p className="pt-2 text-xs text-muted-foreground">
            +{rows.length - SHOWN} randevu daha; işaretledikçe listede yukarı gelir.
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
