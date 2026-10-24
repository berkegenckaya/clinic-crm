"use client"

import { useQueryClient } from "@tanstack/react-query"
import { labFlag, type LabResult, type LabValue, type Species } from "@clinic/contracts"
import {
  ChevronDown,
  FileText,
  FlaskConical,
  LineChart as LineChartIcon,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from "lucide-react"
import { Fragment, useState } from "react"
import { CartesianGrid, Line, LineChart, ReferenceArea, XAxis, YAxis } from "recharts"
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
} from "@/components/ui/alert-dialog"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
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
import { errorMessage } from "@/lib/errors"
import { openFile } from "@/lib/files"
import { formatDate } from "@/lib/format"
import {
  formatLabNumber,
  labGroups,
  labResultsKey,
  labRows,
  labValueText,
  outOfRange,
  refText,
  useLabResults,
  type LabRow,
} from "@/lib/labs"
import type { PatientFile } from "@clinic/contracts"
import { cn } from "@/lib/utils"
import { LabResultDialog, type LabResultBody } from "./lab-result-dialog"

const printUrl = (patientId: string, id: string) =>
  `/print/patients/${patientId}?doc=lab&record=${id}`

/** "24,1 ▲" in red when outside the range it was measured with. */
export function LabCell({ v }: { v: LabValue | undefined }) {
  if (!v) return <span className="text-muted-foreground">—</span>
  const flag = labFlag(v)
  return (
    <span className={cn("tabular-nums", flag && "font-medium text-destructive")}>
      {labValueText(v)}
      {flag ? (
        <span className="ml-0.5 text-xs" aria-label={flag === "high" ? "yüksek" : "düşük"}>
          {flag === "high" ? "▲" : "▼"}
        </span>
      ) : null}
    </span>
  )
}

const trendConfig = { value: { label: "Sonuç", color: "var(--chart-1)" } } satisfies ChartConfig

/** One parameter over time, oldest first, the latest reference range shaded. */
function Trend({ row, results }: { row: LabRow; results: LabResult[] }) {
  const points = results
    .map((r) => ({ on: r.takenOn, value: row.cells.get(r.id)?.value ?? null }))
    .filter((p): p is { on: string; value: number } => p.value !== null)
    .reverse()
  return (
    <ChartContainer config={trendConfig} className="aspect-auto h-36 w-full">
      <LineChart data={points} margin={{ left: -12, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        {row.refLow !== null || row.refHigh !== null ? (
          <ReferenceArea
            y1={row.refLow ?? undefined}
            y2={row.refHigh ?? undefined}
            fill="var(--chart-2)"
            fillOpacity={0.12}
            ifOverflow="extendDomain"
          />
        ) : null}
        <XAxis
          dataKey="on"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={(v: string) => formatDate(v)}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={48}
          domain={["auto", "auto"]}
          tickFormatter={(v: number) => formatLabNumber(v)}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, p) => formatDate(p[0]?.payload.on)}
              indicator="dot"
            />
          }
        />
        <Line
          dataKey="value"
          type="monotone"
          stroke="var(--color-value)"
          strokeWidth={2}
          dot={{ r: 3 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  )
}

/** Hayvan kartı → "Bilgiler": the latest result and how many values were off. */
export function LabsOverview({ patientId, onOpen }: { patientId: string; onOpen: () => void }) {
  const list = useLabResults(patientId)
  const last = list.data?.[0]
  const off = last ? outOfRange(last.values) : 0
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="size-4 text-primary" /> Tahliller
        </CardTitle>
        <CardDescription>
          {list.data ? (list.data.length ? `${list.data.length} tahlil` : "Henüz tahlil yok") : "…"}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={onOpen} className="text-muted-foreground">
            Tümü
          </Button>
        </CardAction>
      </CardHeader>
      {last ? (
        <CardContent className="grid gap-1 text-sm">
          <p className="truncate">
            <span className="text-muted-foreground tabular-nums">{formatDate(last.takenOn)}</span> ·{" "}
            {last.panelName}
          </p>
          <p className={off ? "text-destructive" : "text-muted-foreground"}>
            {off ? `${off} değer aralık dışı` : "Tüm değerler aralıkta"}
          </p>
        </CardContent>
      ) : null}
    </Card>
  )
}

type Dialog = { editing?: LabResult; visitId?: string }

/**
 * Hayvan kartı → "Tahliller" (V3b, K-052): one comparison table per panel,
 * dates as columns (newest first), out-of-range values marked; a row opens
 * its trend.
 */
export function AnimalLabs({ patientId, species }: { patientId: string; species: Species | null }) {
  const queryClient = useQueryClient()
  const canWrite = useCan("clinical.write")
  const results = useLabResults(patientId)
  const groups = labGroups(results.data ?? [])
  const [groupKey, setGroupKey] = useState<string | null>(null)
  const [trend, setTrend] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [deleting, setDeleting] = useState<LabResult | null>(null)

  const group = groups.find((g) => g.key === groupKey) ?? groups[0]
  const rows = group ? labRows(group.results) : []
  const withNotes = (group?.results ?? []).filter((r) => r.notes)

  async function run<T>(fn: () => Promise<T>, ok: string): Promise<T | null> {
    try {
      const r = await fn()
      toast.success(ok)
      return r
    } catch (e) {
      toast.error(errorMessage(e))
      return null
    } finally {
      await queryClient.invalidateQueries({ queryKey: labResultsKey(patientId) })
      queryClient.invalidateQueries({ queryKey: ["patient-files", patientId] })
      // The fee is a service line and a debt.
      queryClient.invalidateQueries({ queryKey: ["clinical", patientId] })
      queryClient.invalidateQueries({ queryKey: ["finance"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
    }
  }

  async function save(body: LabResultBody) {
    const editing = dialog?.editing
    if (editing)
      return !!(await run(
        () => api.patch(`/lab-results/${editing.id}`, body),
        "Tahlil güncellendi",
      ))
    const r = await run(
      () => api.post<LabResult>(`/patients/${patientId}/lab-results`, body),
      "Tahlil kaydedildi",
    )
    if (r) setGroupKey(r.panelId ?? `name:${r.panelName}`)
    return !!r
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Tahliller</CardTitle>
          <CardDescription>
            {results.isPending
              ? "…"
              : group
                ? `${group.results.length} sonuç · son ${formatDate(group.results[0]!.takenOn)}`
                : "Henüz tahlil yok."}
          </CardDescription>
          {canWrite ? (
            <CardAction>
              <Button size="sm" onClick={() => setDialog({})}>
                <Plus /> Tahlil ekle
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        {results.isPending ? (
          <CardContent>
            <Skeleton className="h-48" />
          </CardContent>
        ) : group ? (
          <CardContent className="grid gap-3 px-0 sm:px-6">
            {groups.length > 1 ? (
              <div className="px-4 sm:px-0">
                <Select value={group.key} onValueChange={setGroupKey}>
                  <SelectTrigger size="sm" className="w-full sm:w-64" aria-label="Panel">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {groups.map((g) => (
                      <SelectItem key={g.key} value={g.key}>
                        {g.name} ({g.results.length})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 min-w-36 bg-card pl-4 sm:pl-2">
                    Parametre
                  </TableHead>
                  <TableHead className="hidden sm:table-cell">Referans</TableHead>
                  {group.results.map((r) => (
                    <TableHead key={r.id} className="min-w-24 align-bottom">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-mx-2 h-auto flex-col items-start gap-0 px-2 py-1 text-left font-normal"
                          >
                            <span className="flex items-center gap-1 font-medium text-foreground tabular-nums">
                              {formatDate(r.takenOn)}
                              <ChevronDown className="size-3 text-muted-foreground" />
                            </span>
                            <span className="max-w-28 truncate text-xs text-muted-foreground">
                              {[r.file ? "PDF" : null, r.lab ?? "Klinik içi"]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          {r.file ? (
                            <DropdownMenuItem
                              onSelect={() =>
                                void openFile(r.file as PatientFile).catch((e) =>
                                  toast.error(errorMessage(e)),
                                )
                              }
                            >
                              <FileText /> Belgeyi aç
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem asChild>
                            <a href={printUrl(patientId, r.id)} target="_blank" rel="noopener">
                              <Printer /> Yazdır
                            </a>
                          </DropdownMenuItem>
                          {canWrite ? (
                            <>
                              <DropdownMenuItem onSelect={() => setDialog({ editing: r })}>
                                <Pencil /> Düzenle
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => setDeleting(r)}
                              >
                                <Trash2 /> Sil
                              </DropdownMenuItem>
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableHead>
                  ))}
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const numeric = group.results.filter(
                    (r) => row.cells.get(r.id)?.value != null,
                  ).length
                  const open = trend === row.code
                  return (
                    <Fragment key={row.code}>
                      <TableRow>
                        <TableCell className="sticky left-0 z-10 bg-card pl-4 whitespace-normal sm:pl-2">
                          <span className="block">{row.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {[row.unit, refText(row)].filter(Boolean).join(" · ") || row.code}
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                          {refText(row) || "—"}
                        </TableCell>
                        {group.results.map((r) => (
                          <TableCell key={r.id}>
                            <LabCell v={row.cells.get(r.id)} />
                          </TableCell>
                        ))}
                        <TableCell className="pr-4 sm:pr-2">
                          {numeric > 1 ? (
                            <Button
                              size="icon"
                              variant={open ? "secondary" : "ghost"}
                              className="size-7"
                              aria-label={`${row.name} grafiği`}
                              aria-expanded={open}
                              onClick={() => setTrend(open ? null : row.code)}
                            >
                              <LineChartIcon />
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                      {open ? (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={group.results.length + 3} className="p-2">
                            <p className="px-2 text-xs text-muted-foreground">
                              {row.name}
                              {row.unit ? ` (${row.unit})` : ""} · gölgeli alan referans aralığı
                            </p>
                            <Trend row={row} results={group.results} />
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
            {withNotes.length || group.results.some((r) => r.fee) ? (
              <ul className="grid gap-1 px-4 text-sm sm:px-0">
                {group.results.map((r) =>
                  r.notes || r.fee ? (
                    <li key={r.id} className="text-muted-foreground">
                      <span className="tabular-nums">{formatDate(r.takenOn)}</span>
                      {r.notes ? <span className="text-foreground"> · {r.notes}</span> : null}
                      {r.fee ? ` · ${r.fee.name} ${formatMoney(r.fee.price)}` : null}
                    </li>
                  ) : null,
                )}
              </ul>
            ) : null}
          </CardContent>
        ) : (
          <CardContent>
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FlaskConical />
                </EmptyMedia>
                <EmptyTitle>Henüz tahlil yok</EmptyTitle>
                <EmptyDescription>
                  Laboratuvarın PDF&apos;ini ya da sonucun fotoğrafını yükleyin; değerler okunur,
                  zaman içindeki değişim burada tablo ve grafikle görünür.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        )}
      </Card>

      {dialog ? (
        <LabResultDialog
          key={dialog.editing?.id ?? "new"}
          patientId={patientId}
          species={species}
          editing={dialog.editing}
          visitId={dialog.visitId}
          onClose={() => setDialog(null)}
          onSave={save}
        />
      ) : null}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tahlil silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Yanlış girilen kayıtlar için. Ücret yazıldıysa iptal edilir; laboratuvar belgesi
              Dosyalar sekmesinde kalır.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                deleting &&
                void run(() => api.delete(`/lab-results/${deleting.id}`), "Tahlil silindi")
              }
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
