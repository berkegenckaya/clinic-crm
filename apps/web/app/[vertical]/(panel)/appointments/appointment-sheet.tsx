"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Armchair,
  CalendarClock,
  ClipboardPlus,
  DoorOpen,
  Pencil,
  Phone,
  Stethoscope,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { PaymentDialog } from "@/components/finance/payment-dialogs"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useVertical } from "@/components/vertical-provider"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatDayTitle, STATUS_LABELS, timeOf, wall } from "@/lib/calendar"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import type { Appointment, AppointmentStatus, Unit } from "@/lib/types"
import { appointmentLabel } from "@/lib/vet"

const STATUSES: AppointmentStatus[] = ["scheduled", "arrived", "completed", "no_show", "cancelled"]

function Row({ icon: Icon, children }: { icon: typeof Phone; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function AppointmentSheet({
  appointment: a,
  units,
  onClose,
  onEdit,
}: {
  appointment: Appointment | null
  units: Unit[]
  onClose: () => void
  onEdit: (a: Appointment) => void
}) {
  const queryClient = useQueryClient()
  const canWrite = useCan("appointments.write")
  const canClinical = useCan("clinical.write")
  const canCollect = useCan("finance.collect")
  const vet = useVertical() === "vet"
  const [paying, setPaying] = useState(false)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["appointments"] })

  const setStatus = useMutation({
    mutationFn: (status: AppointmentStatus) =>
      api.patch<Appointment>(`/appointments/${a!.id}`, { status, version: a!.version }),
    onSuccess: (u) => {
      refresh()
      toast.success(`Durum: ${STATUS_LABELS[u.status]}`)
    },
    onError: (e) => {
      refresh()
      toast.error(errorMessage(e))
    },
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/appointments/${a!.id}`),
    onSuccess: () => {
      refresh()
      toast.success("Randevu silindi")
      onClose()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Sheet open={!!a} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-md">
        {a ? (
          <>
            <SheetHeader>
              <SheetTitle>{appointmentLabel(a, vet)}</SheetTitle>
              <SheetDescription>
                Dosya #{a.patient.fileNo}
                {a.title ? ` · ${a.title}` : ""}
              </SheetDescription>
            </SheetHeader>
            <div className="grid gap-5 px-4">
              <div className="grid gap-3">
                <Row icon={CalendarClock}>
                  <span className="first-letter:uppercase">{formatDayTitle(wall(a.startsAt))}</span>
                  <span className="block text-muted-foreground">
                    {timeOf(a.startsAt)} – {timeOf(a.endsAt)}
                  </span>
                </Row>
                <Row icon={vet ? DoorOpen : Armchair}>
                  {units.find((u) => u.id === a.unitId)?.name ?? "—"}
                </Row>
                <Row icon={Stethoscope}>{a.doctorName ?? "Hekim atanmadı"}</Row>
                <Row icon={Phone}>
                  {a.patient.phoneE164 ? (
                    <a href={`tel:${a.patient.phoneE164}`} className="text-primary hover:underline">
                      {formatPhone(a.patient.phoneE164)}
                    </a>
                  ) : (
                    "—"
                  )}
                </Row>
              </div>
              {a.notes ? (
                <p className="rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-line">{a.notes}</p>
              ) : null}
              <Separator />
              <div className="grid gap-2">
                <span className="text-sm font-medium">Durum</span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  className="grid w-full grid-cols-5"
                  value={a.status}
                  disabled={!canWrite || setStatus.isPending}
                  onValueChange={(v) =>
                    v && v !== a.status && setStatus.mutate(v as AppointmentStatus)
                  }
                >
                  {STATUSES.map((s) => (
                    <ToggleGroupItem key={s} value={s} className="px-1 text-[13px]">
                      {STATUS_LABELS[s]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              {canClinical || canCollect ? (
                <div className="flex flex-wrap gap-2">
                  {canClinical ? (
                    <Button variant="secondary" asChild className="flex-1">
                      <Link href={`/patients/${a.patientId}?tab=${vet ? "visits" : "treatment"}`}>
                        <ClipboardPlus /> {vet ? "Muayene gir" : "Tedavi gir"}
                      </Link>
                    </Button>
                  ) : null}
                  {canCollect ? (
                    <Button variant="secondary" className="flex-1" onClick={() => setPaying(true)}>
                      <Wallet /> Tahsilat al
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <SheetFooter className="flex-row flex-wrap gap-2">
              <Button variant="outline" asChild className="flex-1">
                <Link href={`/patients/${a.patientId}`}>
                  <UserRound /> Hasta kartı
                </Link>
              </Button>
              {canWrite ? (
                <>
                  <Button variant="outline" className="flex-1" onClick={() => onEdit(a)}>
                    <Pencil /> Düzenle
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Sil"
                        className="text-destructive"
                      >
                        <Trash2 />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Randevu silinsin mi?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Hasta gelmeyecekse silmek yerine durumu “İptal” yapmanız önerilir;
                          iptaller raporlarda görünür.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                        <AlertDialogAction
                          className="bg-destructive text-white hover:bg-destructive/90"
                          onClick={() => remove.mutate()}
                        >
                          Sil
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </>
              ) : null}
            </SheetFooter>
            {canCollect ? (
              <PaymentDialog
                patientId={a.patientId}
                patientName={appointmentLabel(a, vet)}
                open={paying}
                onOpenChange={setPaying}
              />
            ) : null}
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
