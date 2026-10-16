"use client"

import { useQuery } from "@tanstack/react-query"
import {
  Armchair,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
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
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import {
  addDays,
  addMinutes,
  formatDayTitle,
  formatWeekday,
  formatWeekTitle,
  fromDateParam,
  hhmm,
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
} from "@/lib/calendar"
import { csvDate, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import type { Appointment, Branch, Clinic, Member, Unit } from "@/lib/types"
import { cn } from "@/lib/utils"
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
  pointerId: number
  originX: number
  originY: number
  moved: boolean
  col: string
  startMinutes: number
}

export function Calendar() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const canWrite = useCan("appointments.write")

  // Week is the default view; the list shows the same range as a table.
  const view: View = params.get("view") === "day" ? "day" : "week"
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
  const pxPerMin = ROW_PX / slotMinutes

  const days =
    view === "day"
      ? [startOfDay(date)]
      : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(date), i))
  const from = days[0]!
  const to = addDays(days.at(-1)!, 1)

  const appointments = useQuery({
    queryKey: ["appointments", "range", branchId, from.toISOString(), to.toISOString()],
    queryFn: () =>
      api.get<Appointment[]>(
        `/appointments${qs({ from: from.toISOString(), to: to.toISOString(), branchId })}`,
      ),
    enabled: !!branchId,
    placeholderData: (prev) => prev,
  })

  const { start, end } = visibleRange(branch ? [branch.workingHours] : [], days)
  const today = new Date()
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
    const key = view === "day" ? a.unitId : toDateParam(new Date(a.startsAt))
    byColumn.set(key, [...(byColumn.get(key) ?? []), a])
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
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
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
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({
      appointment: a,
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      moved: false,
      col: view === "day" ? a.unitId : toDateParam(new Date(a.startsAt)),
      startMinutes: minutesOfDay(new Date(a.startsAt)),
    })
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const dx = e.clientX - drag.originX
    const dy = e.clientY - drag.originY
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    const original = minutesOfDay(new Date(drag.appointment.startsAt))
    const duration = durationOf(drag.appointment)
    const snapped = Math.round((original + dy / pxPerMin) / slotMinutes) * slotMinutes
    setDrag({
      ...drag,
      moved: true,
      startMinutes: Math.min(Math.max(snapped, start), end - Math.min(duration, end - start)),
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
    const column = columns.find((c) => c.key === d.col)
    if (!column) return
    const startsAt = addMinutes(startOfDay(column.date), d.startMinutes)
    const a = d.appointment
    if (startsAt.getTime() === Date.parse(a.startsAt) && (column.unitId ?? a.unitId) === a.unitId)
      return
    const ok = await save(a.id, {
      unitId: column.unitId ?? a.unitId,
      startsAt: startsAt.toISOString(),
      endsAt: addMinutes(startsAt, durationOf(a)).toISOString(),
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
            onValueChange={(v) => v && setParams({ view: v === "week" ? null : v })}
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
              const time = (iso: string) =>
                new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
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
                  "Ünit",
                  "İşlem",
                  "Durum",
                ],
                [...visible]
                  .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
                  .map((a) => [
                    csvDate(a.startsAt),
                    time(a.startsAt),
                    time(a.endsAt),
                    `${a.patient.firstName} ${a.patient.lastName}`,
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
            <EmptyMedia variant="icon">
              <Armchair />
            </EmptyMedia>
            <EmptyTitle>Bu şubede ünit yok</EmptyTitle>
            <EmptyDescription>
              Takvimde her ünit bir sütundur. Önce şubenize ünit ekleyin.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild>
              <Link href="/branches">Şubeler ve üniteler</Link>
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
                    {events.map((a) => {
                      const s = new Date(a.startsAt)
                      const top = (minutesOfDay(s) - start) * pxPerMin
                      const h = Math.max(durationOf(a) * pxPerMin, 18)
                      const l = lanes.get(a.id) ?? { lane: 0, lanes: 1 }
                      const dragging = drag?.moved && drag.appointment.id === a.id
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
                            {a.patient.firstName} {a.patient.lastName}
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
                        </button>
                      )
                    })}

                    {drag?.moved && drag.col === c.key ? (
                      <div
                        className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md border-2 border-dashed border-primary bg-primary/15 px-1.5 py-0.5 text-xs font-medium"
                        style={{
                          top: (drag.startMinutes - start) * pxPerMin,
                          height: Math.max(durationOf(drag.appointment) * pxPerMin, 18),
                        }}
                      >
                        {hhmm(drag.startMinutes)} · {drag.appointment.patient.firstName}{" "}
                        {drag.appointment.patient.lastName}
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
