"use client"

import { useQuery } from "@tanstack/react-query"
import {
  Armchair,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Download,
  List,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  AppointmentDialog,
  type AppointmentDraft,
  type CalendarResources,
  durationOf,
  useSaveAppointment,
} from "@/components/appointment-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useUnitTerm, useVertical } from "@/components/vertical-provider"
import { useIsMobile } from "@/hooks/use-mobile"
import { useCan, useMe } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import {
  addDays,
  addMinutes,
  formatDayTitle,
  formatWeekday,
  formatWeekTitle,
  fromDateParam,
  hhmm,
  instant,
  isSameDay,
  layoutLanes,
  minutesOfDay,
  STATUS_LABELS,
  STATUS_STYLES,
  startOfDay,
  startOfWeek,
  timeOf,
  toDateParam,
  visibleRange,
  wall,
  wallNow,
} from "@/lib/calendar"
import { exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import type { Appointment, Branch, Clinic, Member, Unit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { appointmentLabel } from "@/lib/vet"
import { AppointmentList } from "./appointment-list"
import { AppointmentSheet } from "./appointment-sheet"

const ROW_PX = 28
const ALL = "all"
const TREATING = new Set(["owner", "admin", "doctor"])

type View = "day" | "week"
type Mode = "calendar" | "list"
type Column = {
  key: string
  title: string
  subtitle?: string
  date: Date
  unitId?: string
  today?: boolean
}
type Drag = {
  appointment: Appointment
  /** Move the whole block, or drag its bottom edge to change the duration. */
  mode: "move" | "resize"
  pointerId: number
  originX: number
  originY: number
  moved: boolean
  col: string
  startMinutes: number
  endMinutes: number
}
type BusySlot = { id: string; unitId: string; startsAt: string; endsAt: string }

export function Calendar() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const canWrite = useCan("appointments.write")
  const role = useMe().data?.role

  const vet = useVertical() === "vet"
  const unitTerm = useUnitTerm()
  // Week by default, day on a phone (K-053: a week of narrow columns is
  // unreadable there); the list shows the same range as a table.
  const defaultView: View = useIsMobile() ? "day" : "week"
  const viewParam = params.get("view")
  const view: View = viewParam === "day" || viewParam === "week" ? viewParam : defaultView
  const mode: Mode = params.get("mode") === "list" ? "list" : "calendar"
  const date = fromDateParam(params.get("date"))
  const doctorFilter = params.get("doctor") ?? ALL

  const setParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }

  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units") })
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })

  const activeBranches = branches.data?.filter((b) => b.isActive) ?? []
  const branchId =
    activeBranches.find((b) => b.id === params.get("branch"))?.id ?? activeBranches[0]?.id ?? null
  const branch = activeBranches.find((b) => b.id === branchId)
  const branchUnits = units.data?.filter((u) => u.isActive && u.branchId === branchId) ?? []
  const doctors = members.data?.filter((m) => m.isActive && TREATING.has(m.role)) ?? []
  const slotMinutes = clinic.data?.settings.slotMinutes ?? 15
  // Doctors limited to their own patients see other bookings as "busy" (K-037).
  const ownOnly = role === "doctor" && clinic.data?.settings.doctorPatientScope === "own"
  const pxPerMin = ROW_PX / slotMinutes

  const days =
    view === "day"
      ? [startOfDay(date)]
      : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(date), i))
  const from = days[0]!
  const to = addDays(days.at(-1)!, 1)

  const range = { from: instant(from).toISOString(), to: instant(to).toISOString(), branchId }
  const appointments = useQuery({
    queryKey: ["appointments", "range", branchId, range.from, range.to],
    queryFn: () => api.get<Appointment[]>(`/appointments${qs(range)}`),
    enabled: !!branchId,
    placeholderData: (prev) => prev,
  })
  const busy = useQuery({
    queryKey: ["appointments", "busy", branchId, range.from, range.to],
    queryFn: () => api.get<BusySlot[]>(`/appointments/busy${qs(range)}`),
    enabled: !!branchId && ownOnly,
    placeholderData: (prev) => prev,
  })

  const { start, end } = visibleRange(branch ? [branch.workingHours] : [], days)
  const today = wallNow()
  const columns: Column[] =
    view === "day"
      ? branchUnits.map((u) => ({ key: u.id, title: u.name, date: days[0]!, unitId: u.id }))
      : days.map((d) => ({
          key: toDateParam(d),
          title: formatWeekday(d),
          subtitle: String(d.getDate()),
          date: d,
          today: isSameDay(d, today),
        }))

  const visible = (appointments.data ?? []).filter(
    (a) => doctorFilter === ALL || a.doctorId === doctorFilter,
  )
  const byColumn = new Map<string, Appointment[]>()
  for (const a of visible) {
    const key = view === "day" ? a.unitId : toDateParam(wall(a.startsAt))
    byColumn.set(key, [...(byColumn.get(key) ?? []), a])
  }
  const own = new Set(visible.map((a) => a.id))
  const busyByColumn = new Map<string, BusySlot[]>()
  if (ownOnly)
    for (const b of busy.data ?? []) {
      if (own.has(b.id)) continue
      const key = view === "day" ? b.unitId : toDateParam(wall(b.startsAt))
      busyByColumn.set(key, [...(busyByColumn.get(key) ?? []), b])
    }

  // --- dialogs ------------------------------------------------------------------
  const [draft, setDraft] = useState<AppointmentDraft | null>(null)
  const [editing, setEditing] = useState<Appointment | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = appointments.data?.find((a) => a.id === selectedId) ?? null
  const resources: CalendarResources = {
    branches: activeBranches,
    units: units.data ?? [],
    doctors,
    slotMinutes,
  }

  // --- now line + initial scroll ----------------------------------------------
  const [now, setNow] = useState(() => wallNow())
  useEffect(() => {
    const t = setInterval(() => setNow(wallNow()), 60_000)
    return () => clearInterval(t)
  }, [])
  const scroller = useRef<HTMLDivElement>(null)
  const scrolledFor = useRef<string | null>(null)
  useEffect(() => {
    const el = scroller.current
    const key = `${view}-${toDateParam(from)}-${start}`
    if (!el || scrolledFor.current === key || !columns.length) return
    scrolledFor.current = key
    const focus = days.some((d) => isSameDay(d, now)) ? minutesOfDay(now) - 60 : start
    el.scrollTop = Math.max(0, (focus - start) * pxPerMin)
  })

  // --- drag & drop ----------------------------------------------------------------
  const { save, confirm } = useSaveAppointment()
  const [drag, setDrag] = useState<Drag | null>(null)
  const columnAt = (x: number, y: number) =>
    (document.elementFromPoint(x, y)?.closest("[data-col]") as HTMLElement | null)?.dataset.col

  const onPointerDown = (e: React.PointerEvent, a: Appointment) => {
    if (e.button !== 0) return
    e.stopPropagation()
    if (!canWrite || a.status === "cancelled") {
      setSelectedId(a.id)
      return
    }
    const target = e.target as HTMLElement
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const startMinutes = minutesOfDay(wall(a.startsAt))
    setDrag({
      appointment: a,
      mode: target.closest("[data-resize]") ? "resize" : "move",
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      moved: false,
      col: view === "day" ? a.unitId : toDateParam(wall(a.startsAt)),
      startMinutes,
      endMinutes: startMinutes + durationOf(a),
    })
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const dx = e.clientX - drag.originX
    const dy = e.clientY - drag.originY
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    const original = minutesOfDay(wall(drag.appointment.startsAt))
    const duration = durationOf(drag.appointment)
    if (drag.mode === "resize") {
      const snappedEnd =
        Math.round((original + duration + dy / pxPerMin) / slotMinutes) * slotMinutes
      setDrag({
        ...drag,
        moved: true,
        endMinutes: Math.min(Math.max(snappedEnd, original + slotMinutes), end),
      })
      return
    }
    const snapped = Math.round((original + dy / pxPerMin) / slotMinutes) * slotMinutes
    setDrag({
      ...drag,
      moved: true,
      startMinutes: Math.min(Math.max(snapped, start), end - Math.min(duration, end - start)),
      endMinutes: 0,
      col: columnAt(e.clientX, e.clientY) ?? drag.col,
    })
  }
  const onPointerUp = async (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const d = drag
    setDrag(null)
    if (!d.moved) {
      setSelectedId(d.appointment.id)
      return
    }
    const a = d.appointment
    if (d.mode === "resize") {
      const minutes = d.endMinutes - d.startMinutes
      if (minutes === durationOf(a)) return
      const endsAt = addMinutes(wall(a.startsAt), minutes)
      const ok = await save(a.id, { endsAt: instant(endsAt).toISOString(), version: a.version })
      if (ok) toast.success(`Süre ${minutes} dk, bitiş ${hhmm(d.endMinutes)}`)
      return
    }
    const column = columns.find((c) => c.key === d.col)
    if (!column) return
    const startsAt = addMinutes(startOfDay(column.date), d.startMinutes)
    if (
      instant(startsAt).getTime() === Date.parse(a.startsAt) &&
      (column.unitId ?? a.unitId) === a.unitId
    )
      return
    const ok = await save(a.id, {
      unitId: column.unitId ?? a.unitId,
      startsAt: instant(startsAt).toISOString(),
      endsAt: instant(addMinutes(startsAt, durationOf(a))).toISOString(),
      version: a.version,
    })
    if (ok) toast.success(`Randevu ${hhmm(d.startMinutes)} saatine taşındı`)
  }

  const onGridClick = (e: React.MouseEvent<HTMLDivElement>, column: Column) => {
    if (!canWrite) return
    const rect = e.currentTarget.getBoundingClientRect()
    const minutes =
      start + Math.floor((e.clientY - rect.top) / pxPerMin / slotMinutes) * slotMinutes
    setDraft({
      date: column.date,
      startMinutes: minutes,
      unitId: column.unitId ?? branchUnits[0]?.id,
      doctorId: doctorFilter === ALL ? undefined : doctorFilter,
    })
  }

  // --- render -------------------------------------------------------------------
  const loading = clinic.isPending || branches.isPending || units.isPending
  const hours: number[] = []
  for (let m = start; m < end; m += 60) hours.push(m)
  const height = (end - start) * pxPerMin
  const step = view === "day" ? 1 : 7

  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center">
            <Button
              variant="outline"
              size="icon"
              aria-label="Önceki"
              onClick={() => setParams({ date: toDateParam(addDays(date, -step)) })}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Sonraki"
              className="ml-1"
              onClick={() => setParams({ date: toDateParam(addDays(date, step)) })}
            >
              <ChevronRight />
            </Button>
          </div>
          <Button variant="outline" onClick={() => setParams({ date: null })}>
            Bugün
          </Button>
          <h1 className="text-lg font-semibold tracking-tight first-letter:uppercase sm:text-xl">
            {view === "day" ? formatDayTitle(date) : formatWeekTitle(from)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            value={mode}
            aria-label="Görünüm"
            onValueChange={(v) => v && setParams({ mode: v === "calendar" ? null : v })}
          >
            <ToggleGroupItem value="calendar" aria-label="Takvim" title="Takvim">
              <CalendarDays />
            </ToggleGroupItem>
            <ToggleGroupItem value="list" aria-label="Liste" title="Liste">
              <List />
            </ToggleGroupItem>
          </ToggleGroup>
          <ToggleGroup
            type="single"
            variant="outline"
            value={view}
            onValueChange={(v) => v && setParams({ view: v === defaultView ? null : v })}
          >
            <ToggleGroupItem value="day">Gün</ToggleGroupItem>
            <ToggleGroupItem value="week">Hafta</ToggleGroupItem>
          </ToggleGroup>
          {activeBranches.length > 1 ? (
            <Select value={branchId ?? undefined} onValueChange={(v) => setParams({ branch: v })}>
              <SelectTrigger className="w-40" aria-label="Şube">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {activeBranches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Select
            value={doctorFilter}
            onValueChange={(v) => setParams({ doctor: v === ALL ? null : v })}
          >
            <SelectTrigger className="w-44" aria-label="Hekim">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tüm hekimler</SelectItem>
              {doctors.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            aria-label="Görünen randevuları Excel'e aktar"
            title="Görünen randevuları Excel'e aktar"
            disabled={!visible.length}
            onClick={() => {
              const unitName = new Map((units.data ?? []).map((u) => [u.id, u.name]))
              exportCsv(
                "appointments",
                "randevular",
                [
                  "Tarih",
                  "Başlangıç",
                  "Bitiş",
                  "Hasta",
                  "Dosya no",
                  "Telefon",
                  "Hekim",
                  unitTerm.one,
                  "İşlem",
                  "Durum",
                ],
                [...visible]
                  .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
                  .map((a) => [
                    wall(a.startsAt).toLocaleDateString("tr-TR"),
                    timeOf(a.startsAt),
                    timeOf(a.endsAt),
                    appointmentLabel(a, vet),
                    a.patient.fileNo,
                    a.patient.phoneE164 ? formatPhone(a.patient.phoneE164) : "",
                    a.doctorName,
                    unitName.get(a.unitId),
                    a.title,
                    STATUS_LABELS[a.status],
                  ]),
              ).catch((e) => toast.error(errorMessage(e)))
            }}
          >
            <Download />
          </Button>
          {canWrite ? (
            <Button
              onClick={() =>
                setDraft({
                  date,
                  startMinutes: isSameDay(date, now)
                    ? Math.ceil(minutesOfDay(now) / slotMinutes) * slotMinutes
                    : start,
                  unitId: branchUnits[0]?.id,
                  doctorId: doctorFilter === ALL ? undefined : doctorFilter,
                  pickFree: true,
                })
              }
            >
              <CalendarPlus /> Yeni randevu
            </Button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-[60svh]" />
      ) : mode === "list" ? (
        <AppointmentList
          days={days}
          appointments={visible}
          units={units.data ?? []}
          loading={appointments.isPending}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      ) : !branchUnits.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">{vet ? <DoorOpen /> : <Armchair />}</EmptyMedia>
            <EmptyTitle>Bu şubede {unitTerm.lower} yok</EmptyTitle>
            <EmptyDescription>
              Takvimde her {unitTerm.lower} bir sütundur. Önce şubenize {unitTerm.lower} ekleyin.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild>
              <Link href="/branches">Şubeler ve {unitTerm.manyLower}</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <div
            ref={scroller}
            className="max-h-[calc(100svh-13rem)] min-h-96 overflow-auto overscroll-contain"
          >
            <div
              className="grid min-w-full"
              style={{
                gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(${view === "day" ? "9rem" : "7.5rem"}, 1fr))`,
              }}
            >
              {/* header row */}
              <div className="sticky top-0 left-0 z-30 border-b bg-card" />
              {columns.map((c) => (
                <div
                  key={c.key}
                  className={cn(
                    "sticky top-0 z-20 flex h-12 flex-col items-center justify-center border-b border-l bg-card px-2 text-center",
                    c.today && "text-primary",
                  )}
                >
                  {view === "week" ? (
                    <button
                      type="button"
                      className="grid leading-tight hover:underline"
                      onClick={() => setParams({ view: "day", date: c.key })}
                    >
                      <span className="text-xs text-muted-foreground uppercase">{c.title}</span>
                      <span className={cn("text-base font-semibold", c.today && "text-primary")}>
                        {c.subtitle}
                      </span>
                    </button>
                  ) : (
                    <span className="truncate text-sm font-medium">{c.title}</span>
                  )}
                </div>
              ))}

              {/* time gutter */}
              <div className="sticky left-0 z-10 bg-card" style={{ height, position: "sticky" }}>
                {hours.map((m) => (
                  <div
                    key={m}
                    className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground tabular-nums"
                    style={{ top: (m - start) * pxPerMin }}
                  >
                    {m === start ? "" : hhmm(m)}
                  </div>
                ))}
              </div>

              {/* columns */}
              {columns.map((c) => {
                const events = byColumn.get(c.key) ?? []
                const lanes = layoutLanes(events)
                const isToday = isSameDay(c.date, now)
                const nowMin = minutesOfDay(now)
                return (
                  <div
                    key={c.key}
                    data-col={c.key}
                    className="relative border-l"
                    style={{
                      height,
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${ROW_PX * (60 / slotMinutes) - 1}px, var(--border) ${ROW_PX * (60 / slotMinutes) - 1}px, var(--border) ${ROW_PX * (60 / slotMinutes)}px)`,
                    }}
                    onClick={(e) => onGridClick(e, c)}
                  >
                    {(busyByColumn.get(c.key) ?? []).map((b) => (
                      <div
                        key={b.id}
                        aria-hidden
                        className="pointer-events-none absolute inset-x-0.5 overflow-hidden rounded-md border border-dashed border-muted-foreground/30 bg-muted/70 px-1.5 py-0.5 text-[11px] text-muted-foreground"
                        style={{
                          top: (minutesOfDay(wall(b.startsAt)) - start) * pxPerMin,
                          height: Math.max(durationOf(b) * pxPerMin, 18),
                        }}
                      >
                        Dolu
                      </div>
                    ))}
                    {events.map((a) => {
                      const s = wall(a.startsAt)
                      const top = (minutesOfDay(s) - start) * pxPerMin
                      const resizing =
                        drag?.moved && drag.mode === "resize" && drag.appointment.id === a.id
                      const h = Math.max(
                        (resizing ? drag!.endMinutes - drag!.startMinutes : durationOf(a)) *
                          pxPerMin,
                        18,
                      )
                      const l = lanes.get(a.id) ?? { lane: 0, lanes: 1 }
                      const dragging =
                        drag?.moved && drag.mode === "move" && drag.appointment.id === a.id
                      const resizable = canWrite && a.status !== "cancelled"
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onPointerDown={(e) => onPointerDown(e, a)}
                          onPointerMove={onPointerMove}
                          onPointerUp={onPointerUp}
                          onPointerCancel={() => setDrag(null)}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.key === "Enter" && setSelectedId(a.id)}
                          className={cn(
                            "absolute touch-none overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-xs shadow-xs transition-colors select-none",
                            STATUS_STYLES[a.status],
                            canWrite && a.status !== "cancelled"
                              ? "cursor-grab active:cursor-grabbing"
                              : "cursor-pointer",
                            dragging && "opacity-30",
                            selectedId === a.id && "ring-2 ring-ring",
                          )}
                          style={{
                            top,
                            height: h,
                            left: `calc(${(l.lane / l.lanes) * 100}% + 2px)`,
                            width: `calc(${100 / l.lanes}% - 4px)`,
                          }}
                        >
                          <span className="block truncate font-medium">
                            {appointmentLabel(a, vet)}
                          </span>
                          {h >= 34 ? (
                            <span className="block truncate text-[11px] opacity-80">
                              {timeOf(a.startsAt)}–{timeOf(a.endsAt)}
                              {a.title ? ` · ${a.title}` : ""}
                            </span>
                          ) : null}
                          {h >= 52 && a.doctorName ? (
                            <span className="block truncate text-[11px] opacity-70">
                              {a.doctorName}
                            </span>
                          ) : null}
                          {resizing ? (
                            <span className="absolute right-1 bottom-0.5 rounded bg-background/90 px-1 text-[11px] font-medium tabular-nums">
                              {hhmm(drag!.endMinutes)} · {drag!.endMinutes - drag!.startMinutes} dk
                            </span>
                          ) : null}
                          {resizable ? (
                            <span
                              data-resize
                              title="Süreyi değiştirmek için sürükleyin"
                              className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize after:absolute after:bottom-0.5 after:left-1/2 after:h-0.5 after:w-6 after:-translate-x-1/2 after:rounded-full after:bg-current after:opacity-0 hover:after:opacity-40"
                            />
                          ) : null}
                        </button>
                      )
                    })}

                    {drag?.moved && drag.mode === "move" && drag.col === c.key ? (
                      <div
                        className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md border-2 border-dashed border-primary bg-primary/15 px-1.5 py-0.5 text-xs font-medium"
                        style={{
                          top: (drag.startMinutes - start) * pxPerMin,
                          height: Math.max(durationOf(drag.appointment) * pxPerMin, 18),
                        }}
                      >
                        {hhmm(drag.startMinutes)} · {appointmentLabel(drag.appointment, vet)}
                      </div>
                    ) : null}

                    {isToday && nowMin >= start && nowMin <= end ? (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive"
                        style={{ top: (nowMin - start) * pxPerMin }}
                      >
                        <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-destructive" />
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        </Card>
      )}

      <AppointmentDialog
        open={!!draft || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setDraft(null)
            setEditing(null)
          }
        }}
        appointment={editing}
        draft={draft}
        resources={resources}
      />
      <AppointmentSheet
        appointment={selected}
        units={units.data ?? []}
        onClose={() => setSelectedId(null)}
        onEdit={(a) => {
          setSelectedId(null)
          setEditing(a)
        }}
      />
      {confirm}
    </>
  )
}
