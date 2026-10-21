"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Hourglass,
  Search,
  Undo2,
  X,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Fragment, useMemo, useState } from "react"
import { toast } from "sonner"
import { AnamnesisAlerts } from "@/components/anamnesis/patient-anamnesis"
import { ListPager, usePages } from "@/components/list-pager"
import { PageHeader } from "@/components/page-header"
import { PatientTreatment } from "@/components/treatment/patient-treatment"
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
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import {
  formatMoney,
  itemNet,
  ITEM_STATUS_LABELS,
  itemLocation,
  PLAN_STATUS_LABELS,
  type CatalogItem,
  type PlanItem,
  type PlanStatus,
} from "@/lib/clinical"
import { csvDate, csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { formatDate } from "@/lib/format"
import type { Member } from "@/lib/types"
import { cn } from "@/lib/utils"
import { UnscheduledCard } from "./unscheduled-card"

type Row = PlanItem & {
  createdAt: string
  plan: { name: string; status: PlanStatus; version: number }
  doctorId: string | null
  doctorName: string | null
  patient: { id: string; fileNo: number; firstName: string; lastName: string }
}

type View = "pending" | "offer" | "done"

const VIEWS: Record<View, { label: string; query: Record<string, string> }> = {
  pending: { label: "Bekleyen", query: { status: "planned", planStatus: "approved" } },
  offer: { label: "Teklif aşamasında", query: { status: "planned", planStatus: "draft" } },
  done: { label: "Yapılan", query: { status: "done" } },
}

const LIMIT = 500
const DAY = 86_400_000
const sum = (rows: Row[] | undefined) => rows?.reduce((s, r) => s + itemNet(r), 0)
const lower = (s: string) => s.toLocaleLowerCase("tr-TR")

// --- period (done view) -------------------------------------------------------
type Period = "this_month" | "last_month" | "last_3_months" | "this_year" | "custom"
const PERIOD_LABELS: Record<Period, string> = {
  this_month: "Bu ay",
  last_month: "Geçen ay",
  last_3_months: "Son 3 ay",
  this_year: "Bu yıl",
  custom: "Tarih aralığı",
}
const dateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

function periodRange(p: Period, custom: { from: string; to: string }) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const [from, to] =
    p === "this_month"
      ? [new Date(y, m, 1), new Date(y, m + 1, 1)]
      : p === "last_month"
        ? [new Date(y, m - 1, 1), new Date(y, m, 1)]
        : p === "last_3_months"
          ? [new Date(y, m - 2, 1), new Date(y, m + 1, 1)]
          : p === "this_year"
            ? [new Date(y, 0, 1), new Date(y + 1, 0, 1)]
            : [
                new Date(`${custom.from}T00:00:00`),
                new Date(new Date(`${custom.to}T00:00:00`).getTime() + DAY),
              ]
  return { from: from.toISOString(), to: to.toISOString() }
}

// --- filters ----------------------------------------------------------------
type Waiting = "all" | "30" | "90"
type Sort = "amount" | "oldest" | "newest" | "name"
const SORT_LABELS: Record<Sort, string> = {
  amount: "Tutar (yüksek)",
  oldest: "En eski",
  newest: "En yeni",
  name: "Hasta adı",
}

type Group = {
  patient: Row["patient"]
  rows: Row[]
  total: number
  /** Oldest planned date (waiting views) or latest done date. */
  date: number
  doctors: string[]
}

function useItems(query: Record<string, string | undefined>) {
  return useQuery({
    queryKey: ["treatment-items", query],
    queryFn: () => api.get<Row[]>(`/treatment-plan-items${qs({ ...query, limit: LIMIT })}`),
  })
}

function Stat({
  title,
  icon: Icon,
  rows,
  footer,
  active,
  onClick,
}: {
  title: string
  icon: typeof Hourglass
  rows: Row[] | undefined
  footer: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className="text-left">
      <Card
        className={active ? "gap-3 ring-2 ring-primary" : "gap-3 transition hover:bg-accent/40"}
      >
        <CardHeader>
          <CardDescription>{title}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums">
            {rows === undefined ? <Skeleton className="h-8 w-28" /> : formatMoney(sum(rows)!)}
          </CardTitle>
          <CardAction>
            <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <Icon className="size-4.5" />
            </span>
          </CardAction>
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          {rows === undefined ? "…" : `${rows.length} kalem · ${footer}`}
        </CardContent>
      </Card>
    </button>
  )
}

/**
 * Clinic-wide treatment list: approved but not done, offered, and done in a
 * period; grouped by patient so a long list stays scannable.
 */
export function Treatments() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const view = (params.get("view") as View | null) ?? "pending"
  const setView = (v: View) => router.replace(`${pathname}?view=${v}`, { scroll: false })
  const [doctorId, setDoctorId] = useState("all")
  const [period, setPeriod] = useState<Period>("this_month")
  const [custom, setCustom] = useState(() => {
    const now = new Date()
    return { from: dateInput(new Date(now.getFullYear(), now.getMonth(), 1)), to: dateInput(now) }
  })
  const [q, setQ] = useState("")
  const [category, setCategory] = useState("all")
  const [waiting, setWaiting] = useState<Waiting>("all")
  const [sort, setSort] = useState<Sort>("amount")
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const range = periodRange(period, custom)
  const doctor = doctorId === "all" ? undefined : doctorId

  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const doctors = (members.data ?? []).filter((m) => ["owner", "admin", "doctor"].includes(m.role))
  const catalog = useQuery({
    queryKey: ["treatment-catalog", "all"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog?includeInactive=true"),
  })
  const categoryOf = useMemo(
    () => new Map((catalog.data ?? []).map((c) => [c.id, c.category])),
    [catalog.data],
  )
  const categories = [...new Set((catalog.data ?? []).map((c) => c.category))]

  const pending = useItems({ ...VIEWS.pending.query, doctorId: doctor })
  const offer = useItems({ ...VIEWS.offer.query, doctorId: doctor })
  const done = useItems({ ...VIEWS.done.query, doctorId: doctor, ...range })
  const current = { pending, offer, done }[view]
  const queryClient = useQueryClient()
  const canWrite = useCan("clinical.write")
  const [open, setOpen] = useState<Row["patient"] | null>(null)

  // --- filtering and grouping (client side, on at most LIMIT rows) ----------------
  const [now] = useState(() => Date.now())
  const rows = useMemo(() => {
    if (!current.data) return undefined
    const term = lower(q.trim())
    const minAge = view !== "done" && waiting !== "all" ? Number(waiting) * DAY : 0
    return current.data.filter(
      (r) =>
        (!term ||
          lower(`${r.patient.firstName} ${r.patient.lastName}`).includes(term) ||
          String(r.patient.fileNo) === term.replace(/^#/, "") ||
          lower(r.name).includes(term)) &&
        (category === "all" || (r.catalogId && categoryOf.get(r.catalogId) === category)) &&
        (!minAge || now - Date.parse(r.createdAt) >= minAge),
    )
  }, [current.data, q, category, categoryOf, waiting, view, now])

  const groups = useMemo(() => {
    if (!rows) return undefined
    const byPatient = new Map<string, Group>()
    for (const r of rows) {
      const date = Date.parse(view === "done" ? r.doneAt! : r.createdAt)
      const g = byPatient.get(r.patient.id)
      if (!g) {
        byPatient.set(r.patient.id, {
          patient: r.patient,
          rows: [r],
          total: itemNet(r),
          date,
          doctors: r.doctorName ? [r.doctorName] : [],
        })
        continue
      }
      g.rows.push(r)
      g.total += itemNet(r)
      g.date = view === "done" ? Math.max(g.date, date) : Math.min(g.date, date)
      if (r.doctorName && !g.doctors.includes(r.doctorName)) g.doctors.push(r.doctorName)
    }
    const list = [...byPatient.values()]
    const name = (g: Group) => `${g.patient.firstName} ${g.patient.lastName}`
    const compare: Record<Sort, (a: Group, b: Group) => number> = {
      amount: (a, b) => b.total - a.total,
      oldest: (a, b) => a.date - b.date,
      newest: (a, b) => b.date - a.date,
      name: (a, b) => name(a).localeCompare(name(b), "tr-TR"),
    }
    return list.sort(compare[sort])
  }, [rows, sort, view])

  // 25 patients per page; any filter, sort or tab change goes back to page 1.
  const pager = usePages(
    groups,
    25,
    [view, doctor, range?.from, range?.to, q, category, waiting, sort].join("|"),
  )

  const filtered = q.trim() !== "" || category !== "all" || (view !== "done" && waiting !== "all")
  const allOpen = !!groups?.length && groups.every((g) => expanded.has(g.patient.id))
  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  /** Row action: runs, refreshes the list (and that patient's chart), toasts the result. */
  async function act(
    r: Row,
    fn: () => Promise<unknown>,
    ok: string,
    undo?: () => Promise<unknown>,
  ) {
    const refresh = () => {
      queryClient.invalidateQueries({ queryKey: ["treatment-items"] })
      queryClient.invalidateQueries({ queryKey: ["appointments", "unscheduled-plans"] })
      queryClient.invalidateQueries({ queryKey: ["clinical", r.patient.id] })
    }
    try {
      await fn()
      toast.success(ok, {
        action: undo
          ? {
              label: "Geri al",
              onClick: () => void undo().then(refresh, (e) => toast.error(errorMessage(e))),
            }
          : undefined,
      })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      refresh()
    }
  }
  const setItem = (r: Row, status: "planned" | "done" | "cancelled") =>
    api.patch(`/treatment-plan-items/${r.id}`, { status })

  function exportRows() {
    exportCsv(
      "treatments",
      `tedaviler-${view}`,
      [
        "Hasta",
        "Dosya no",
        "Diş / bölge",
        "Tedavi",
        "Kategori",
        "Plan",
        "Plan durumu",
        "Hekim",
        "Durum",
        "Tarih",
        "Tutar (TL)",
      ],
      (groups ?? []).flatMap((g) =>
        g.rows.map((r) => [
          `${r.patient.firstName} ${r.patient.lastName}`,
          r.patient.fileNo,
          itemLocation(r),
          r.name,
          r.catalogId ? categoryOf.get(r.catalogId) : "",
          r.plan.name,
          PLAN_STATUS_LABELS[r.plan.status],
          r.doctorName,
          ITEM_STATUS_LABELS[r.status],
          csvDate(r.doneAt ?? r.createdAt),
          csvMoney(itemNet(r)),
        ]),
      ),
    ).catch((e) => toast.error(errorMessage(e)))
  }

  const waitingText = (g: Group) => {
    if (view === "done") return `Son: ${formatDate(new Date(g.date).toISOString())}`
    const days = Math.floor((now - g.date) / DAY)
    return days < 1 ? "Bugün eklendi" : `${days} gündür bekliyor`
  }

  return (
    <>
      <PageHeader
        title="Tedaviler"
        description="Kliniğin tüm hastalarındaki planlanan ve yapılan tedaviler."
        actions={
          <>
            <Button variant="outline" disabled={!rows?.length} onClick={exportRows}>
              <Download /> Excel&apos;e aktar
            </Button>
            <Select value={doctorId} onValueChange={setDoctorId}>
              <SelectTrigger className="w-52" aria-label="Hekim">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm hekimler</SelectItem>
                {doctors.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          title="Bekleyen tedaviler"
          icon={Hourglass}
          rows={pending.data}
          footer="kabul edilen planlarda"
          active={view === "pending"}
          onClick={() => setView("pending")}
        />
        <Stat
          title="Teklif aşamasında"
          icon={FileText}
          rows={offer.data}
          footer="hastanın kararı bekleniyor"
          active={view === "offer"}
          onClick={() => setView("offer")}
        />
        <Stat
          title={`Yapılan · ${PERIOD_LABELS[period]}`}
          icon={CheckCircle2}
          rows={done.data}
          footer="tamamlandı"
          active={view === "done"}
          onClick={() => setView("done")}
        />
      </div>

      <UnscheduledCard doctorId={doctor} />

      <Card>
        <CardHeader className="grid gap-3">
          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList>
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <TabsTrigger key={v} value={v}>
                  {VIEWS[v].label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="w-full sm:w-72">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Hasta, dosya no veya tedavi"
                aria-label="Ara"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </InputGroup>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="w-44" aria-label="Tedavi türü">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm tedavi türleri</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {view === "done" ? (
              <>
                <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
                  <SelectTrigger className="w-40" aria-label="Dönem">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
                      <SelectItem key={p} value={p}>
                        {PERIOD_LABELS[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {period === "custom" ? (
                  <div className="flex items-center gap-1">
                    <Input
                      type="date"
                      className="w-38"
                      aria-label="Başlangıç"
                      value={custom.from}
                      max={custom.to}
                      onChange={(e) =>
                        e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))
                      }
                    />
                    <span className="text-muted-foreground">–</span>
                    <Input
                      type="date"
                      className="w-38"
                      aria-label="Bitiş"
                      value={custom.to}
                      min={custom.from}
                      onChange={(e) =>
                        e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))
                      }
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <Select value={waiting} onValueChange={(v) => setWaiting(v as Waiting)}>
                <SelectTrigger className="w-44" aria-label="Bekleme süresi">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm bekleyenler</SelectItem>
                  <SelectItem value="30">30+ gündür bekleyen</SelectItem>
                  <SelectItem value="90">90+ gündür bekleyen</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
              <SelectTrigger className="w-40" aria-label="Sıralama">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SORT_LABELS) as Sort[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {SORT_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filtered ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQ("")
                  setCategory("all")
                  setWaiting("all")
                }}
              >
                <X /> Filtreleri temizle
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              disabled={!groups?.length}
              onClick={() =>
                setExpanded(allOpen ? new Set() : new Set(groups!.map((g) => g.patient.id)))
              }
            >
              {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
              {allOpen ? "Tümünü kapat" : "Tümünü aç"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {current.isError ? (
            <p className="text-sm text-destructive">{errorMessage(current.error)}</p>
          ) : !groups ? (
            <Skeleton className="h-48" />
          ) : groups.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ClipboardList />
                </EmptyMedia>
                <EmptyTitle>Kayıt yok</EmptyTitle>
                <EmptyDescription>
                  {filtered
                    ? "Filtrelere uyan tedavi yok."
                    : view === "done"
                      ? "Bu dönemde yapıldı olarak işaretlenen tedavi yok."
                      : "Tedaviler hasta kartındaki Tedavi sekmesinden planlanır."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Hasta</TableHead>
                  <TableHead>Tedaviler</TableHead>
                  <TableHead className="hidden lg:table-cell">Hekim</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    {view === "done" ? "Yapıldı" : "Bekleme"}
                  </TableHead>
                  <TableHead className="text-right">Tutar</TableHead>
                  {canWrite ? <TableHead className="w-24" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pager.rows.map((g) => {
                  const isOpen = expanded.has(g.patient.id)
                  const age = (now - g.date) / DAY
                  return (
                    <Fragment key={g.patient.id}>
                      <TableRow
                        className="cursor-pointer"
                        aria-expanded={isOpen}
                        onClick={() => toggle(g.patient.id)}
                      >
                        <TableCell className="text-muted-foreground">
                          {isOpen ? (
                            <ChevronDown className="size-4" />
                          ) : (
                            <ChevronRight className="size-4" />
                          )}
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            className="font-medium hover:text-primary hover:underline"
                            title="Tedavi ekranını aç"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpen(g.patient)
                            }}
                          >
                            {g.patient.firstName} {g.patient.lastName}
                          </button>
                          <span className="ml-2 font-mono text-xs text-muted-foreground">
                            #{g.patient.fileNo}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-72 truncate text-muted-foreground">
                          <span className="font-medium text-foreground">{g.rows.length} kalem</span>
                          <span className="hidden md:inline">
                            {" · "}
                            {[...new Set(g.rows.map((r) => r.name))].join(", ")}
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground lg:table-cell">
                          {g.doctors.join(", ") || "—"}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <span
                            className={cn(
                              "text-muted-foreground",
                              view !== "done" && age >= 90 && "font-medium text-destructive",
                              view !== "done" && age >= 30 && age < 90 && "text-chart-3",
                            )}
                          >
                            {waitingText(g)}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatMoney(g.total)}
                        </TableCell>
                        {canWrite ? <TableCell /> : null}
                      </TableRow>
                      {isOpen
                        ? g.rows.map((r) => (
                            <TableRow key={r.id} className="bg-muted/30 hover:bg-muted/50">
                              <TableCell />
                              <TableCell className="pl-6 tabular-nums">{itemLocation(r)}</TableCell>
                              <TableCell className="whitespace-normal">
                                {r.name}
                                <Badge
                                  variant="outline"
                                  className="ml-2 hidden font-normal md:inline-flex"
                                >
                                  {r.plan.name} · {PLAN_STATUS_LABELS[r.plan.status]}
                                </Badge>
                              </TableCell>
                              <TableCell className="hidden text-muted-foreground lg:table-cell">
                                {r.doctorName ?? "—"}
                              </TableCell>
                              <TableCell className="hidden text-muted-foreground sm:table-cell">
                                {formatDate(view === "done" ? r.doneAt : r.createdAt)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatMoney(itemNet(r))}
                              </TableCell>
                              {canWrite ? (
                                <TableCell className="text-right">
                                  <RowActions
                                    view={view}
                                    onDone={() =>
                                      act(
                                        r,
                                        () => setItem(r, "done"),
                                        "Tedavi yapıldı olarak işaretlendi",
                                        () => setItem(r, "planned"),
                                      )
                                    }
                                    onCancel={() =>
                                      act(
                                        r,
                                        () => setItem(r, "cancelled"),
                                        "Tedavi iptal edildi",
                                        () => setItem(r, "planned"),
                                      )
                                    }
                                    onApprove={() =>
                                      act(
                                        r,
                                        () =>
                                          api.patch(`/treatment-plans/${r.planId}`, {
                                            status: "approved",
                                            version: r.plan.version,
                                          }),
                                        `“${r.plan.name}” kabul edildi`,
                                      )
                                    }
                                    onUndo={() =>
                                      act(
                                        r,
                                        () => setItem(r, "planned"),
                                        "Tedavi bekleyenlere alındı",
                                        () => setItem(r, "done"),
                                      )
                                    }
                                  />
                                </TableCell>
                              ) : null}
                            </TableRow>
                          ))
                        : null}
                    </Fragment>
                  )
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell />
                  <TableCell colSpan={2}>
                    {groups.length} hasta · {rows!.length} kalem
                    {current.data!.length >= LIMIT ? ` (ilk ${LIMIT} kayıt)` : ""}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell" />
                  <TableCell className="hidden sm:table-cell" />
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(sum(rows)!)}
                  </TableCell>
                  {canWrite ? <TableCell /> : null}
                </TableRow>
              </TableFooter>
            </Table>
          )}
          {groups?.length ? <ListPager {...pager} label="hasta" /> : null}
        </CardContent>
      </Card>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-6xl">
          <SheetHeader>
            <SheetTitle>
              {open?.firstName} {open?.lastName}
            </SheetTitle>
            <SheetDescription className="flex flex-wrap items-center gap-3">
              <span className="font-mono">Dosya #{open?.fileNo}</span>
              {open ? (
                <Link
                  href={`/patients/${open.id}?tab=treatment`}
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  Hasta kartını aç <ExternalLink className="size-3" />
                </Link>
              ) : null}
            </SheetDescription>
            {open ? (
              <div className="flex flex-wrap gap-1.5">
                <AnamnesisAlerts patientId={open.id} />
              </div>
            ) : null}
          </SheetHeader>
          {open ? (
            <div className="px-4 pb-6">
              <PatientTreatment patientId={open.id} />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}

function RowActions({
  view,
  onDone,
  onCancel,
  onApprove,
  onUndo,
}: {
  view: View
  onDone: () => void
  onCancel: () => void
  onApprove: () => void
  onUndo: () => void
}) {
  if (view === "pending")
    return (
      <div className="flex justify-end gap-1">
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-chart-2"
          title="Yapıldı olarak işaretle"
          aria-label="Yapıldı olarak işaretle"
          onClick={onDone}
        >
          <Check />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          title="İptal et"
          aria-label="İptal et"
          onClick={onCancel}
        >
          <X />
        </Button>
      </div>
    )
  if (view === "offer")
    return (
      <Button
        size="sm"
        variant="outline"
        className="h-7"
        title="Hasta planı kabul etti"
        onClick={onApprove}
      >
        <Check /> Kabul etti
      </Button>
    )
  return (
    <Button
      size="icon"
      variant="ghost"
      className="size-7"
      title="Planlandı durumuna geri al"
      aria-label="Planlandı durumuna geri al"
      onClick={onUndo}
    >
      <Undo2 />
    </Button>
  )
}
