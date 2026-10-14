"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Armchair,
  CalendarClock,
  Pencil,
  Phone,
  Stethoscope,
  Trash2,
  UserRound,
} from "lucide-react"
import Link from "next/link"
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
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatDayTitle, STATUS_LABELS, timeOf } from "@/lib/calendar"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import type { Appointment, AppointmentStatus, Unit } from "@/lib/types"

const STATUSES: AppointmentStatus[] = ["scheduled", "completed", "no_show", "cancelled"]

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
              <SheetTitle>
                {a.patient.firstName} {a.patient.lastName}
              </SheetTitle>
              <SheetDescription>
                Dosya #{a.patient.fileNo}
                {a.title ? ` · ${a.title}` : ""}
              </SheetDescription>
            </SheetHeader>
            <div className="grid gap-5 px-4">
              <div className="grid gap-3">
                <Row icon={CalendarClock}>
                  <span className="first-letter:uppercase">
                    {formatDayTitle(new Date(a.startsAt))}
                  </span>
                  <span className="block text-muted-foreground">
                    {timeOf(a.startsAt)} – {timeOf(a.endsAt)}
                  </span>
                </Row>
                <Row icon={Armchair}>{units.find((u) => u.id === a.unitId)?.name ?? "—"}</Row>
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
                  className="w-full flex-wrap"
                  value={a.status}
                  disabled={!canWrite || setStatus.isPending}
                  onValueChange={(v) =>
                    v && v !== a.status && setStatus.mutate(v as AppointmentStatus)
                  }
                >
                  {STATUSES.map((s) => (
                    <ToggleGroupItem key={s} value={s} className="flex-1">
                      {STATUS_LABELS[s]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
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
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
