"use client"

import type { UnscheduledTreatmentPatient } from "@clinic/contracts"
import { useQuery } from "@tanstack/react-query"
import { CalendarPlus, CalendarX2, Phone } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { formatDate, formatPhone } from "@/lib/format"

const FIRST = 5
const DAY = 86_400_000

export const UNSCHEDULED_KEY = ["appointments", "unscheduled-plans"]

/** Days since an ISO time, "bugün" for today. */
function ago(iso: string | null, now: number) {
  if (!iso) return "—"
  const days = Math.floor((now - Date.parse(iso)) / DAY)
  return days <= 0 ? "bugün" : `${days} gün önce`
}

/**
 * Patients who accepted a plan but have no upcoming appointment (K-039):
 * the list the front desk calls through. Hidden when there is none.
 */
export function UnscheduledCard({ doctorId }: { doctorId?: string }) {
  const canBook = useCan("appointments.write")
  const [all, setAll] = useState(false)
  const [booking, setBooking] = useState<UnscheduledTreatmentPatient | null>(null)
  const [now] = useState(() => Date.now())
  // Under "appointments" so a booking anywhere refreshes it.
  const list = useQuery({
    queryKey: UNSCHEDULED_KEY,
    queryFn: () => api.get<UnscheduledTreatmentPatient[]>("/treatment-plans/unscheduled"),
  })
  const rows = (list.data ?? []).filter((r) => !doctorId || r.doctorId === doctorId)
  if (!rows.length) return null
  const shown = all ? rows : rows.slice(0, FIRST)

  return (
    <Card className="gap-3 border-chart-3/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarX2 className="size-4 text-chart-3" />
          Kabul edildi, randevusu yok
          <span className="text-muted-foreground tabular-nums">· {rows.length}</span>
        </CardTitle>
        <CardDescription>
          Planı kabul eden ama ileri tarihli randevusu olmayan hastalar. Arayıp randevu verin.
        </CardDescription>
        {rows.length > FIRST ? (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
              {all ? "Daha az göster" : `Tümünü göster (${rows.length})`}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-6">Hasta</TableHead>
              <TableHead className="text-right">Bekleyen</TableHead>
              <TableHead className="hidden md:table-cell">Kabul</TableHead>
              <TableHead className="hidden lg:table-cell">Hekim</TableHead>
              <TableHead className="hidden md:table-cell">Son geliş</TableHead>
              <TableHead className="pr-6" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.patient.id}>
                <TableCell className="pl-6">
                  <Link
                    href={`/patients/${r.patient.id}?tab=treatment`}
                    className="font-medium hover:underline"
                  >
                    {r.patient.firstName} {r.patient.lastName}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    #{r.patient.fileNo}
                    {r.patient.phoneE164 ? ` · ${formatPhone(r.patient.phoneE164)}` : ""}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(r.amount)}
                  <span className="block text-xs text-muted-foreground">{r.items} tedavi</span>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <span title={r.approvedAt ? formatDate(r.approvedAt) : undefined}>
                    {ago(r.approvedAt, now)}
                  </span>
                </TableCell>
                <TableCell className="hidden lg:table-cell">{r.doctorName ?? "—"}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {r.lastVisit ? formatDate(r.lastVisit) : "—"}
                </TableCell>
                <TableCell className="pr-6">
                  <div className="flex justify-end gap-1">
                    {r.patient.phoneE164 ? (
                      <Button variant="ghost" size="icon" className="size-8" asChild>
                        <a href={`tel:${r.patient.phoneE164}`} aria-label="Ara" title="Ara">
                          <Phone />
                        </a>
                      </Button>
                    ) : null}
                    {canBook ? (
                      <Button size="sm" variant="outline" onClick={() => setBooking(r)}>
                        <CalendarPlus /> <span className="hidden sm:inline">Randevu ver</span>
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      {booking ? (
        <BookAppointmentDialog
          patient={booking.patient}
          doctorId={booking.doctorId}
          onClose={() => setBooking(null)}
        />
      ) : null}
    </Card>
  )
}
