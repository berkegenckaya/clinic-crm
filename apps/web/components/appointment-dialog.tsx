"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { freeStarts, nextOpenDay, openRanges } from "@clinic/contracts"
import { TriangleAlert } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { type PickedPatient, PatientPicker } from "@/components/patient-picker"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useUnitTerm, useVertical } from "@/components/vertical-provider"
import { useMe } from "@/hooks/use-me"
import { api, ApiError, qs } from "@/lib/api"
import {
  addMinutes,
  DURATIONS,
  fromDateParam,
  hhmm,
  instant,
  minutesOfDay,
  startOfDay,
  timeOf,
  toDateParam,
  wall,
  wallNow,
} from "@/lib/calendar"
import { errorMessage } from "@/lib/errors"
import type { Appointment, AppointmentConflict, Branch, Clinic, Member, Unit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { appointmentLabel } from "@/lib/vet"

const NONE = "__none"
/** Free start chips shown under the date and time. */
const FREE_CHIPS = 8

type BusySlot = {
  id: string
  unitId: string
  doctorId: string | null
  startsAt: string
  endsAt: string
}

export type AppointmentDraft = {
  date: Date
  startMinutes: number
  duration?: number
  unitId?: string
  doctorId?: string
  patient?: PickedPatient
  /** The time is only a guess: show the first free start until the user picks one (K-053). */
  pickFree?: boolean
}

export type CalendarResources = {
  branches: Branch[]
  units: Unit[]
  doctors: Member[]
  slotMinutes: number
}

/**
 * Creates or updates an appointment. An overlap answer (409) turns into a
 * confirmation; "Yine de kaydet" repeats the request with force (K-019).
 */
export function useSaveAppointment() {
  const queryClient = useQueryClient()
  const unitTerm = useUnitTerm()
  const [pending, setPending] = useState<{
    conflicts: AppointmentConflict[]
    retry: () => Promise<boolean>
    resolve: (saved: boolean) => void
  } | null>(null)

  const send = async (id: string | null, body: Record<string, unknown>): Promise<boolean> => {
    try {
      if (id) await api.patch<Appointment>(`/appointments/${id}`, body)
      else await api.post<Appointment>("/appointments", body)
      await queryClient.invalidateQueries({ queryKey: ["appointments"] })
      return true
    } catch (e) {
      if (e instanceof ApiError && e.code === "APPOINTMENT_OVERLAP" && !body.force) {
        return new Promise<boolean>((resolve) =>
          setPending({
            conflicts: (e.body?.conflicts as AppointmentConflict[]) ?? [],
            retry: () => send(id, { ...body, force: true }),
            resolve,
          }),
        )
      }
      toast.error(errorMessage(e))
      if (e instanceof ApiError && e.code === "VERSION_CONFLICT")
        await queryClient.invalidateQueries({ queryKey: ["appointments"] })
      return false
    }
  }

  const confirm = (
    <AlertDialog
      open={!!pending}
      onOpenChange={(o) => {
        if (!o && pending) {
          pending.resolve(false)
          setPending(null)
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-chart-3/15 text-chart-3">
            <TriangleAlert />
          </AlertDialogMedia>
          <AlertDialogTitle>Bu saatte başka randevu var</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <ul className="grid gap-1">
              {pending?.conflicts.map((c) => (
                <li key={c.id}>
                  {timeOf(c.startsAt)}–{timeOf(c.endsAt)} ·{" "}
                  {[
                    c.patient && "aynı hasta",
                    c.unit && `aynı ${unitTerm.lower}`,
                    c.doctor && "aynı hekim",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </li>
              ))}
            </ul>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Vazgeç</AlertDialogCancel>
          <AlertDialogAction
            onClick={async () => {
              const p = pending
              setPending(null)
              if (p) p.resolve(await p.retry())
            }}
          >
            Yine de kaydet
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { save: send, confirm }
}

function timeOptions(slot: number, current: number): number[] {
  const out: number[] = []
  for (let m = 6 * 60; m <= 23 * 60; m += slot) out.push(m)
  if (!out.includes(current)) out.push(current)
  return out.sort((a, b) => a - b)
}

export function AppointmentDialog({
  open,
  onOpenChange,
  appointment,
  draft,
  resources,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this appointment; otherwise create from `draft`. */
  appointment?: Appointment | null
  draft?: AppointmentDraft | null
  resources: CalendarResources
}) {
  const vet = useVertical() === "vet"
  const unitTerm = useUnitTerm()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{appointment ? "Randevuyu düzenle" : "Yeni randevu"}</DialogTitle>
          <DialogDescription>
            {appointment
              ? appointmentLabel(appointment, vet)
              : `Hasta, saat ve ${unitTerm.lower} seçin.`}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <AppointmentForm
            key={appointment?.id ?? "new"}
            appointment={appointment ?? null}
            draft={draft ?? null}
            resources={resources}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function AppointmentForm({
  appointment,
  draft,
  resources,
  onDone,
}: {
  appointment: Appointment | null
  draft: AppointmentDraft | null
  resources: CalendarResources
  onDone: () => void
}) {
  const { branches, units, doctors, slotMinutes } = resources
  const me = useMe().data
  const vet = useVertical() === "vet"
  const unitTerm = useUnitTerm()
  const activeUnits = units.filter((u) => u.isActive || u.id === appointment?.unitId)
  const start = appointment ? wall(appointment.startsAt) : null

  const [patient, setPatient] = useState<PickedPatient | null>(
    appointment ? { id: appointment.patientId, ...appointment.patient } : (draft?.patient ?? null),
  )
  const [date, setDate] = useState(toDateParam(start ?? draft?.date ?? wallNow()))
  const [startMinutes, setStartMinutes] = useState(
    start ? minutesOfDay(start) : (draft?.startMinutes ?? 9 * 60),
  )
  const [duration, setDuration] = useState(
    appointment
      ? Math.round((Date.parse(appointment.endsAt) - Date.parse(appointment.startsAt)) / 60_000)
      : (draft?.duration ?? 30),
  )
  const [unitId, setUnitId] = useState(
    appointment?.unitId ?? draft?.unitId ?? activeUnits[0]?.id ?? "",
  )
  // A doctor booking for themself is the usual case (K-053).
  const [doctorId, setDoctorId] = useState(
    appointment
      ? (appointment.doctorId ?? NONE)
      : (draft?.doctorId ??
          (me?.role === "doctor" ? doctors.find((d) => d.userId === me.user.id)?.id : undefined) ??
          NONE),
  )
  const [title, setTitle] = useState(appointment?.title ?? "")
  const [notes, setNotes] = useState(appointment?.notes ?? "")
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const [timeTouched, setTimeTouched] = useState(false)
  const { save, confirm } = useSaveAppointment()

  // Free starts of the chosen unit (and doctor) that day, from bookings
  // without patient data (K-037) so a doctor sees others' slots too.
  const dayStart = startOfDay(fromDateParam(date))
  const dayFrom = instant(dayStart)
  const today = toDateParam(wallNow())
  const busySlots = useQuery({
    queryKey: ["appointments", "busy", "day", date],
    queryFn: () =>
      api.get<BusySlot[]>(
        `/appointments/busy${qs({
          from: dayFrom.toISOString(),
          to: instant(addMinutes(dayStart, 24 * 60)).toISOString(),
        })}`,
      ),
    enabled: date >= today,
  })
  const branch = branches.find((b) => b.id === activeUnits.find((u) => u.id === unitId)?.branchId)
  const toMin = (iso: string) => Math.round((Date.parse(iso) - dayFrom.getTime()) / 60_000)
  const taken = (busySlots.data ?? [])
    .filter(
      (b) =>
        b.id !== appointment?.id &&
        (b.unitId === unitId || (doctorId !== NONE && b.doctorId === doctorId)),
    )
    .map((b) => ({ start: toMin(b.startsAt), end: toMin(b.endsAt) }))
  const open = branch ? openRanges(branch.workingHours, isoWeekday(dayStart)) : []
  const free =
    busySlots.data && branch && date >= today
      ? freeStarts({
          open,
          busy: taken,
          step: slotMinutes,
          duration,
          notBefore: date === today ? minutesOfDay(wallNow()) : undefined,
        })
      : null
  const time =
    draft?.pickFree && !timeTouched && free?.length && !free.includes(startMinutes)
      ? free[0]!
      : startMinutes
  const pickTime = (m: number) => {
    setTimeTouched(true)
    setStartMinutes(m)
  }
  const clash = taken.some((b) => time < b.end && time + duration > b.start)

  const durations = DURATIONS.includes(duration)
    ? DURATIONS
    : [...DURATIONS, duration].sort((a, b) => a - b)
  const branchesWithUnits = branches.filter((b) => activeUnits.some((u) => u.branchId === b.id))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!patient || !unitId) return
    const startsAt = addMinutes(dayStart, time)
    const body: Record<string, unknown> = {
      unitId,
      doctorId: doctorId === NONE ? (appointment ? null : undefined) : doctorId,
      startsAt: instant(startsAt).toISOString(),
      endsAt: instant(addMinutes(startsAt, duration)).toISOString(),
      title: title.trim() || (appointment ? null : undefined),
      notes: notes.trim() || (appointment ? null : undefined),
    }
    if (appointment) body.version = appointment.version
    else body.patientId = patient.id
    setBusy(true)
    const ok = await save(appointment?.id ?? null, body)
    setBusy(false)
    if (ok) {
      toast.success(appointment ? "Randevu güncellendi" : "Randevu oluşturuldu")
      onDone()
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <Field className="sm:col-span-2" data-invalid={tried && !patient}>
          <FieldLabel htmlFor="ap-patient">Hasta</FieldLabel>
          {appointment ? (
            <Input id="ap-patient" disabled value={appointmentLabel(appointment, vet)} />
          ) : (
            <PatientPicker
              id="ap-patient"
              value={patient}
              onChange={setPatient}
              invalid={tried && !patient}
            />
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="ap-date">Tarih</FieldLabel>
          <Input
            id="ap-date"
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field>
            <FieldLabel htmlFor="ap-time">Saat</FieldLabel>
            <Select value={String(time)} onValueChange={(v) => pickTime(Number(v))}>
              <SelectTrigger id="ap-time" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {timeOptions(slotMinutes, time).map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {hhmm(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="ap-duration">Süre</FieldLabel>
            <Select value={String(duration)} onValueChange={(v) => setDuration(Number(v))}>
              <SelectTrigger id="ap-duration" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {durations.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d < 60
                      ? `${d} dk`
                      : d % 60
                        ? `${Math.floor(d / 60)} sa ${d % 60} dk`
                        : `${d / 60} saat`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        {free ? (
          <div className="grid gap-1.5 sm:col-span-2">
            <p className="text-muted-foreground text-xs">
              {free.length
                ? "Boş saatler"
                : open.length
                  ? `Bu gün seçili ${unitTerm.lower} ve hekim için boş saat yok.`
                  : "Şube bu gün kapalı."}
              {clash ? <span className="text-destructive"> · Seçili saat dolu</span> : null}
            </p>
            {free.length ? (
              <div className="flex flex-wrap gap-1.5">
                {free.slice(0, FREE_CHIPS).map((m) => (
                  <Button
                    key={m}
                    type="button"
                    size="xs"
                    variant={m === time ? "default" : "outline"}
                    className={cn("tabular-nums", m === time && "pointer-events-none")}
                    aria-pressed={m === time}
                    onClick={() => pickTime(m)}
                  >
                    {hhmm(m)}
                  </Button>
                ))}
                {free.length > FREE_CHIPS ? (
                  <span className="text-muted-foreground self-center text-xs">
                    +{free.length - FREE_CHIPS} saat daha
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        <Field data-invalid={tried && !unitId}>
          <FieldLabel htmlFor="ap-unit">{unitTerm.one}</FieldLabel>
          <Select value={unitId} onValueChange={setUnitId}>
            <SelectTrigger id="ap-unit" className="w-full" aria-invalid={tried && !unitId}>
              <SelectValue placeholder={`${unitTerm.one} seçin`} />
            </SelectTrigger>
            <SelectContent>
              {branchesWithUnits.map((b) => (
                <SelectGroup key={b.id}>
                  {branchesWithUnits.length > 1 ? <SelectLabel>{b.name}</SelectLabel> : null}
                  {activeUnits
                    .filter((u) => u.branchId === b.id)
                    .map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
                      </SelectItem>
                    ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="ap-doctor">Hekim</FieldLabel>
          <Select value={doctorId} onValueChange={setDoctorId}>
            <SelectTrigger id="ap-doctor" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Atanmadı</SelectItem>
              {doctors.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="ap-title">İşlem</FieldLabel>
          <Input
            id="ap-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder={
              vet ? "Örn. Muayene, aşı, kısırlaştırma" : "Örn. Kontrol, dolgu, kanal tedavisi"
            }
          />
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="ap-notes">Not</FieldLabel>
          <Textarea
            id="ap-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : null}
          Kaydet
        </Button>
      </DialogFooter>
      {confirm}
    </form>
  )
}

/** Duration in minutes between two ISO times. */
export const durationOf = (a: Pick<Appointment, "startsAt" | "endsAt">) =>
  Math.round((Date.parse(a.endsAt) - Date.parse(a.startsAt)) / 60_000)

const TREATING = new Set(["owner", "admin", "doctor"])

/** Same lists the calendar uses to fill the appointment dialog. */
export function useCalendarResources(enabled: boolean): CalendarResources | null {
  const clinic = useQuery({
    queryKey: ["clinic"],
    queryFn: () => api.get<Clinic>("/clinic"),
    enabled,
  })
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
    enabled,
  })
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units"), enabled })
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => api.get<Member[]>("/members"),
    enabled,
  })
  if (!branches.data || !units.data || !members.data) return null
  return {
    branches: branches.data.filter((b) => b.isActive),
    units: units.data,
    doctors: members.data.filter((m) => m.isActive && TREATING.has(m.role)),
    slotMinutes: clinic.data?.settings.slotMinutes ?? 15,
  }
}

const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1

/**
 * Next free-looking start: the next grid step at least 30 minutes from now
 * (clinic time) while a branch is still open, else the first opening of the
 * next open day — Saturday evening → Monday morning (K-053).
 */
function nextStart({
  branches,
  slotMinutes,
}: CalendarResources): Pick<AppointmentDraft, "date" | "startMinutes"> {
  const now = wallNow()
  const hours = branches.map((b) => b.workingHours)
  const after = Math.ceil((minutesOfDay(now) + 30) / slotMinutes) * slotMinutes
  const today = hours
    .flatMap((h) => openRanges(h, isoWeekday(now)))
    .filter((r) => r.end >= after + 30)
  if (today.length)
    return { date: now, startMinutes: Math.max(after, Math.min(...today.map((r) => r.start))) }
  const day = fromDateParam(nextOpenDay(hours, toDateParam(now)))
  const first = Math.min(
    ...hours.flatMap((h) => openRanges(h, isoWeekday(day)).map((r) => r.start)),
  )
  return { date: day, startMinutes: Number.isFinite(first) ? first : 9 * 60 }
}

/** "Randevu ver" from anywhere outside the calendar, for a known patient. */
export function BookAppointmentDialog({
  patient,
  doctorId,
  onClose,
}: {
  patient: PickedPatient
  doctorId?: string | null
  onClose: () => void
}) {
  const resources = useCalendarResources(true)
  if (!resources) return null
  return (
    <AppointmentDialog
      open
      onOpenChange={(o) => !o && onClose()}
      draft={{
        ...nextStart(resources),
        patient,
        doctorId: doctorId ?? undefined,
        pickFree: true,
      }}
      resources={resources}
    />
  )
}
