"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { ClinicalVisit, Prescription, Species, Vaccination } from "@clinic/contracts"
import {
  CalendarPlus,
  ChevronDown,
  ClipboardPlus,
  FlaskConical,
  HeartPulse,
  MoreHorizontal,
  Pencil,
  Pill,
  Plus,
  Printer,
  Stethoscope,
  Syringe,
  Trash2,
} from "lucide-react"
import { useState } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { toast } from "sonner"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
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
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatDateTime } from "@/lib/format"
import { INVENTORY_KEY } from "@/lib/inventory"
import { labResultsKey, outOfRange, useLabResults } from "@/lib/labs"
import type { Patient } from "@/lib/types"
import { cn } from "@/lib/utils"
import { formatKg, prescriptionLineText, vitalsText } from "@/lib/vet"
import { packagesKey, usePatientPackages } from "./animal-packages"
import { useVaccinations, vaccinationsKey } from "./animal-vaccinations"
import { PrescriptionDialog, type PrescriptionBody } from "./prescription-dialog"
import { VaccinationDialog, type VaccinationBody } from "./vaccination-dialog"
import { LabResultDialog, type LabResultBody } from "./lab-result-dialog"
import { VisitDialog, type VisitBody } from "./visit-dialog"

export const visitsKey = (patientId: string) => ["visits", patientId]
export const prescriptionsKey = (patientId: string) => ["prescriptions", patientId]

export function useVisits(patientId: string) {
  return useQuery({
    queryKey: visitsKey(patientId),
    queryFn: () => api.get<ClinicalVisit[]>(`/patients/${patientId}/visits`),
  })
}

export function usePrescriptions(patientId: string) {
  return useQuery({
    queryKey: prescriptionsKey(patientId),
    queryFn: () => api.get<Prescription[]>(`/patients/${patientId}/prescriptions`),
  })
}

/** Weights oldest first, one per visit that recorded one. */
function weights(visits: ClinicalVisit[]) {
  return visits
    .filter((v) => v.weightKg != null)
    .map((v) => ({ at: v.visitedAt, kg: v.weightKg! }))
    .reverse()
}

const printUrl = (patientId: string, doc: "visit" | "prescription", id: string) =>
  `/print/patients/${patientId}?doc=${doc}&record=${id}`

const chartConfig = { kg: { label: "Kilo (kg)", color: "var(--chart-1)" } } satisfies ChartConfig

function WeightChart({ points }: { points: { at: string; kg: number }[] }) {
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-40 w-full">
      <LineChart data={points} margin={{ left: -20, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="at"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={(v: string) => formatDate(v)}
        />
        {/* Whole kilos around the data: readable ticks for a kitten and a large dog alike. */}
        <YAxis
          tickLine={false}
          axisLine={false}
          width={40}
          allowDecimals={false}
          domain={[
            (m: number) => Math.max(0, Math.floor(m - 0.5)),
            (m: number) => Math.ceil(m + 0.5),
          ]}
          tickFormatter={(v: number) => v.toLocaleString("tr-TR")}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, p) => formatDate(p[0]?.payload.at)}
              indicator="dot"
            />
          }
        />
        <Line
          dataKey="kg"
          type="monotone"
          stroke="var(--color-kg)"
          strokeWidth={2}
          dot={{ r: 3 }}
        />
      </LineChart>
    </ChartContainer>
  )
}

/** "▲ 0,3 kg" since the previous weighing. */
function WeightDelta({ points }: { points: { kg: number }[] }) {
  if (points.length < 2) return null
  const d = points.at(-1)!.kg - points.at(-2)!.kg
  if (Math.abs(d) < 0.005) return <span className="text-muted-foreground">değişmedi</span>
  return (
    <span className={d > 0 ? "text-chart-2" : "text-chart-3"}>
      {d > 0 ? "▲" : "▼"} {formatKg(Math.abs(d))}
    </span>
  )
}

/** Hayvan kartı → "Bilgiler": the last examination and weight. */
export function VisitsOverview({ patientId, onOpen }: { patientId: string; onOpen: () => void }) {
  const list = useVisits(patientId)
  const last = list.data?.[0]
  const points = weights(list.data ?? [])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HeartPulse className="size-4 text-primary" /> Muayeneler
        </CardTitle>
        <CardDescription>
          {list.data
            ? list.data.length
              ? `${list.data.length} muayene`
              : "Henüz muayene kaydı yok"
            : "…"}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={onOpen} className="text-muted-foreground">
            Tümü
          </Button>
        </CardAction>
      </CardHeader>
      {last ? (
        <CardContent className="grid gap-1 text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">
              <span className="text-muted-foreground tabular-nums">
                {formatDate(last.visitedAt)}
              </span>{" "}
              · {last.diagnosis ?? "Tanı girilmedi"}
            </span>
          </div>
          {points.length ? (
            <p className="text-muted-foreground">
              Kilo: <span className="text-foreground">{formatKg(points.at(-1)!.kg)}</span>{" "}
              <WeightDelta points={points} />
            </p>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  )
}

function Soap({ label, text }: { label: string; text: string | null }) {
  if (!text) return null
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-line">{text}</dd>
    </div>
  )
}

function PrescriptionBlock({
  rx,
  patientId,
  canWrite,
  onEdit,
  onDelete,
}: {
  rx: Prescription
  patientId: string
  canWrite: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <Pill className="size-4 text-primary" /> Reçete
          <span className="font-normal text-muted-foreground tabular-nums">
            · {formatDate(rx.issuedOn)}
            {rx.doctorName ? ` · ${rx.doctorName}` : ""}
          </span>
        </p>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" asChild>
            <a href={printUrl(patientId, "prescription", rx.id)} target="_blank" rel="noopener">
              <Printer /> <span className="hidden sm:inline">Yazdır</span>
            </a>
          </Button>
          {canWrite ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label="Reçete işlemleri"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil /> Düzenle
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                  <Trash2 /> Sil
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      <ol className="grid gap-1 text-sm">
        {rx.items.map((l, i) => (
          <li key={i}>
            <span className="font-medium">{l.name}</span>
            {prescriptionLineText(l) ? (
              <span className="text-muted-foreground"> — {prescriptionLineText(l)}</span>
            ) : null}
            {l.instructions ? (
              <span className="block text-xs text-muted-foreground">{l.instructions}</span>
            ) : null}
          </li>
        ))}
      </ol>
      {rx.notes ? <p className="text-xs text-muted-foreground">{rx.notes}</p> : null}
    </div>
  )
}

type Dialog =
  | { kind: "visit"; editing?: ClinicalVisit }
  | { kind: "prescription"; visitId?: string; editing?: Prescription }
  | { kind: "vaccination"; visitId: string }
  | { kind: "lab"; visitId: string }
  | { kind: "appointment"; doctorId: string | null }

/**
 * Hayvan kartı → "Muayeneler" (V3a, K-051): weight trend, then the visits
 * newest first. A visit card holds its prescriptions and applications and
 * the shortcuts to add them.
 */
export function AnimalVisits({
  patient,
  species,
  onOpenServices,
  onOpenLabs,
}: {
  patient: Patient
  species: Species | null
  onOpenServices: () => void
  onOpenLabs: () => void
}) {
  const patientId = patient.id
  const queryClient = useQueryClient()
  const canWrite = useCan("clinical.write")
  const canBook = useCan("appointments.write")
  const visits = useVisits(patientId)
  const rxs = usePrescriptions(patientId)
  const shots = useVaccinations(patientId)
  const packages = usePatientPackages(patientId)
  const labs = useLabResults(patientId)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [deleting, setDeleting] = useState<
    { kind: "visit"; visit: ClinicalVisit } | { kind: "prescription"; rx: Prescription } | null
  >(null)

  const list = visits.data ?? []
  const points = weights(list)
  const loose = (rxs.data ?? []).filter((r) => !r.visitId)
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  // The first visit is open until the member collapses or opens another.
  const isOpen = (v: ClinicalVisit, i: number) => open.has(v.id) || (i === 0 && open.size === 0)

  async function run<T>(fn: () => Promise<T>, ok: string): Promise<T | null> {
    try {
      const r = await fn()
      toast.success(ok)
      return r
    } catch (e) {
      toast.error(errorMessage(e))
      return null
    } finally {
      await queryClient.invalidateQueries({ queryKey: visitsKey(patientId) })
      queryClient.invalidateQueries({ queryKey: prescriptionsKey(patientId) })
      queryClient.invalidateQueries({ queryKey: vaccinationsKey(patientId) })
      queryClient.invalidateQueries({ queryKey: packagesKey(patientId) })
      queryClient.invalidateQueries({ queryKey: labResultsKey(patientId) })
      queryClient.invalidateQueries({ queryKey: ["patient-files", patientId] })
      queryClient.invalidateQueries({ queryKey: ["visit-diagnoses"] })
      queryClient.invalidateQueries({ queryKey: INVENTORY_KEY })
      queryClient.invalidateQueries({ queryKey: ["vaccinations", "due"] })
      // The fee is a service line and a debt.
      queryClient.invalidateQueries({ queryKey: ["clinical", patientId] })
      queryClient.invalidateQueries({ queryKey: ["finance"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
    }
  }

  async function saveVisit(body: VisitBody) {
    const editing = dialog?.kind === "visit" ? dialog.editing : undefined
    // The dialog leaves the charge out when editing.
    if (editing)
      return !!(await run(() => api.patch(`/visits/${editing.id}`, body), "Muayene güncellendi"))
    const v = await run(
      () => api.post<ClinicalVisit>(`/patients/${patientId}/visits`, body),
      "Muayene kaydedildi",
    )
    if (v) setOpen(new Set([v.id]))
    return !!v
  }

  async function savePrescription(body: PrescriptionBody) {
    const editing = dialog?.kind === "prescription" ? dialog.editing : undefined
    // Editing opens without a visit, so the body carries none.
    if (editing)
      return !!(await run(
        () => api.patch(`/prescriptions/${editing.id}`, body),
        "Reçete güncellendi",
      ))
    return !!(await run(
      () => api.post(`/patients/${patientId}/prescriptions`, body),
      "Reçete kaydedildi",
    ))
  }

  const saveVaccination = (visitId: string) => async (body: VaccinationBody) =>
    !!(await run(
      () => api.post(`/patients/${patientId}/vaccinations`, { ...body, visitId }),
      "Uygulama kaydedildi",
    ))

  const saveLab = async (body: LabResultBody) =>
    !!(await run(() => api.post(`/patients/${patientId}/lab-results`, body), "Tahlil kaydedildi"))

  const lastWeight = points.length ? { kg: points.at(-1)!.kg, on: points.at(-1)!.at } : null

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Muayeneler</CardTitle>
          <CardDescription>
            {visits.isPending ? (
              "…"
            ) : points.length ? (
              <span>
                Kilo: <span className="text-foreground">{formatKg(points.at(-1)!.kg)}</span>{" "}
                <WeightDelta points={points} /> · {formatDate(points.at(-1)!.at)}
              </span>
            ) : list.length ? (
              "Kilo girilmedi."
            ) : (
              "Henüz muayene yok."
            )}
          </CardDescription>
          {canWrite ? (
            <CardAction>
              <Button size="sm" onClick={() => setDialog({ kind: "visit" })}>
                <Plus /> Yeni muayene
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        {points.length > 1 ? (
          <CardContent>
            <WeightChart points={points} />
          </CardContent>
        ) : null}
      </Card>

      {visits.isPending ? (
        <Skeleton className="h-40" />
      ) : list.length ? (
        list.map((v, i) => {
          const expanded = isOpen(v, i)
          const vRx = (rxs.data ?? []).filter((r) => r.visitId === v.id)
          const vShots = (shots.data ?? []).filter((s) => s.visitId === v.id)
          const vLabs = (labs.data ?? []).filter((l) => l.visitId === v.id)
          const vitals = vitalsText(v)
          return (
            <Card key={v.id} className="gap-0 py-0">
              <button
                type="button"
                className="flex w-full items-start gap-3 px-4 py-3 text-left sm:px-6"
                aria-expanded={expanded}
                onClick={() => toggle(v.id)}
              >
                <div className="grid flex-1 gap-0.5">
                  <p className="text-sm">
                    <span className="tabular-nums">{formatDateTime(v.visitedAt)}</span>
                    {v.doctorName ? (
                      <span className="text-muted-foreground"> · {v.doctorName}</span>
                    ) : null}
                  </p>
                  <p className={cn("font-medium", !v.diagnosis && "text-muted-foreground")}>
                    {v.diagnosis ?? "Tanı girilmedi"}
                  </p>
                  {!expanded && (vitals || v.complaint) ? (
                    <p className="line-clamp-1 text-xs text-muted-foreground">
                      {[vitals, v.complaint].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {vRx.length ? (
                    <Badge variant="outline" className="font-normal">
                      <Pill /> {vRx.length}
                    </Badge>
                  ) : null}
                  {vShots.length ? (
                    <Badge variant="outline" className="font-normal">
                      <Syringe /> {vShots.length}
                    </Badge>
                  ) : null}
                  {vLabs.length ? (
                    <Badge variant="outline" className="font-normal">
                      <FlaskConical /> {vLabs.length}
                    </Badge>
                  ) : null}
                  <ChevronDown
                    className={cn(
                      "size-4 text-muted-foreground transition-transform",
                      expanded && "rotate-180",
                    )}
                  />
                </div>
              </button>
              {expanded ? (
                <div className="grid gap-4 border-t px-4 py-4 sm:px-6">
                  {vitals ? <p className="text-sm tabular-nums">{vitals}</p> : null}
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <Soap label="Şikayet / anamnez" text={v.complaint} />
                    <Soap label="Muayene bulguları" text={v.findings} />
                    <Soap label="Tanı" text={v.diagnosis} />
                    <Soap label="Tedavi planı / not" text={v.plan} />
                  </dl>
                  {vRx.map((rx) => (
                    <PrescriptionBlock
                      key={rx.id}
                      rx={rx}
                      patientId={patientId}
                      canWrite={canWrite}
                      onEdit={() => setDialog({ kind: "prescription", editing: rx })}
                      onDelete={() => setDeleting({ kind: "prescription", rx })}
                    />
                  ))}
                  {vLabs.length ? (
                    <ul className="grid gap-1 text-sm">
                      {vLabs.map((l) => {
                        const off = outOfRange(l.values)
                        return (
                          <li key={l.id}>
                            <button
                              type="button"
                              className="text-left hover:underline"
                              onClick={onOpenLabs}
                            >
                              <FlaskConical className="mr-1.5 inline size-4 text-muted-foreground" />
                              {l.panelName}
                              <span className={off ? "text-destructive" : "text-muted-foreground"}>
                                {" "}
                                · {off ? `${off} değer aralık dışı` : "aralıkta"}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  ) : null}
                  {vShots.length || v.fee ? (
                    <ul className="grid gap-1 text-sm">
                      {v.fee ? (
                        <li className="flex justify-between gap-3">
                          <span>
                            <Stethoscope className="mr-1.5 inline size-4 text-muted-foreground" />
                            {v.fee.name}
                          </span>
                          <span className="tabular-nums">{formatMoney(v.fee.price)}</span>
                        </li>
                      ) : null}
                      {vShots.map((s: Vaccination) => (
                        <li key={s.id}>
                          <Syringe className="mr-1.5 inline size-4 text-muted-foreground" />
                          {s.name}
                          {s.inventoryItemName && s.inventoryItemName !== s.name ? (
                            <span className="text-muted-foreground"> · {s.inventoryItemName}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {canWrite ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDialog({ kind: "prescription", visitId: v.id })}
                        >
                          <Pill /> Reçete yaz
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDialog({ kind: "vaccination", visitId: v.id })}
                        >
                          <Syringe /> Uygulama yap
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDialog({ kind: "lab", visitId: v.id })}
                        >
                          <FlaskConical /> Tahlil ekle
                        </Button>
                        <Button size="sm" variant="outline" onClick={onOpenServices}>
                          <ClipboardPlus /> Hizmet ekle
                        </Button>
                      </>
                    ) : null}
                    {canBook ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDialog({ kind: "appointment", doctorId: v.doctorId })}
                      >
                        <CalendarPlus /> Kontrol randevusu
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" asChild>
                      <a href={printUrl(patientId, "visit", v.id)} target="_blank" rel="noopener">
                        <Printer /> Yazdır
                      </a>
                    </Button>
                    {canWrite ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            aria-label="Muayene işlemleri"
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => setDialog({ kind: "visit", editing: v })}
                          >
                            <Pencil /> Düzenle
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setDeleting({ kind: "visit", visit: v })}
                          >
                            <Trash2 /> Sil
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </Card>
          )
        })
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Stethoscope />
            </EmptyMedia>
            <EmptyTitle>Henüz muayene yok</EmptyTitle>
            <EmptyDescription>
              Muayenede şikayeti, bulguları, tanıyı ve vitalleri kaydedin; kilo grafiği buradan
              oluşur.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {loose.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Muayenesiz reçeteler</CardTitle>
            <CardDescription>Bir muayeneye bağlı olmayan reçeteler.</CardDescription>
            {canWrite ? (
              <CardAction>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog({ kind: "prescription" })}
                >
                  <Pill /> Reçete yaz
                </Button>
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent className="grid gap-3">
            {loose.map((rx) => (
              <PrescriptionBlock
                key={rx.id}
                rx={rx}
                patientId={patientId}
                canWrite={canWrite}
                onEdit={() => setDialog({ kind: "prescription", editing: rx })}
                onDelete={() => setDeleting({ kind: "prescription", rx })}
              />
            ))}
          </CardContent>
        </Card>
      ) : null}

      {dialog?.kind === "visit" ? (
        <VisitDialog
          key={dialog.editing?.id ?? "new"}
          editing={dialog.editing}
          lastWeight={lastWeight}
          onClose={() => setDialog(null)}
          onSave={saveVisit}
        />
      ) : null}
      {dialog?.kind === "prescription" ? (
        <PrescriptionDialog
          key={dialog.editing?.id ?? "new"}
          editing={dialog.editing}
          visitId={dialog.visitId}
          onClose={() => setDialog(null)}
          onSave={savePrescription}
        />
      ) : null}
      {dialog?.kind === "vaccination" ? (
        <VaccinationDialog
          species={species}
          history={shots.data ?? []}
          packages={packages.data}
          onClose={() => setDialog(null)}
          onSave={saveVaccination(dialog.visitId)}
        />
      ) : null}
      {dialog?.kind === "lab" ? (
        <LabResultDialog
          patientId={patientId}
          species={species}
          visitId={dialog.visitId}
          onClose={() => setDialog(null)}
          onSave={saveLab}
        />
      ) : null}
      {dialog?.kind === "appointment" ? (
        <BookAppointmentDialog
          patient={patient}
          doctorId={dialog.doctorId}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleting?.kind === "visit" ? "Muayene silinsin mi?" : "Reçete silinsin mi?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.kind === "visit"
                ? "Yanlış girilen kayıtlar için. Muayene ücreti yazıldıysa iptal edilir; bu muayenedeki reçeteler ve uygulamalar silinmez, hayvanın kaydında kalır."
                : "Yanlış girilen reçeteler için."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                if (deleting?.kind === "visit")
                  void run(() => api.delete(`/visits/${deleting.visit.id}`), "Muayene silindi")
                else if (deleting)
                  void run(() => api.delete(`/prescriptions/${deleting.rx.id}`), "Reçete silindi")
              }}
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
