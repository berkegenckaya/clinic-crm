"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { PatientPackage, Species, Vaccination } from "@clinic/contracts"
import { BellOff, MoreHorizontal, Package, Pencil, Printer, Syringe, Trash2 } from "lucide-react"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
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
import { errorMessage } from "@/lib/errors"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import { daysFromToday, doseText, dueText } from "@/lib/vet"
import { INVENTORY_KEY } from "@/lib/inventory"
import {
  CancelPackageDialog,
  PackageCard,
  packagesKey,
  SellPackageDialog,
  useCanSellPackages,
  usePatientPackages,
} from "./animal-packages"
import { VaccinationDialog, type VaccinationBody } from "./vaccination-dialog"

/** Due within this many days counts as "yaklaşıyor". */
const SOON = 7

export const vaccinationsKey = (patientId: string) => ["vaccinations", patientId]

export function useVaccinations(patientId: string) {
  return useQuery({
    queryKey: vaccinationsKey(patientId),
    queryFn: () => api.get<Vaccination[]>(`/patients/${patientId}/vaccinations`),
  })
}

/** Open due dates, soonest first: what the reminders are about. */
export function openDues(list: Vaccination[]) {
  return list
    .filter((v) => v.nextDueOn && !v.superseded)
    .sort((a, b) => a.nextDueOn!.localeCompare(b.nextDueOn!))
}

export function DueBadge({ v }: { v: Vaccination }) {
  if (v.superseded)
    return <span className="text-xs text-muted-foreground">Sonraki doz yapıldı</span>
  if (!v.nextDueOn) return <span className="text-xs text-muted-foreground">Hatırlatma yok</span>
  const n = daysFromToday(v.nextDueOn)
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        n < 0 && "border-destructive/40 bg-destructive/10 text-destructive",
        n >= 0 && n <= SOON && "border-chart-3/50 bg-chart-3/10 text-chart-3",
      )}
    >
      {n < 0 ? "Gecikti" : n <= SOON ? "Yaklaşıyor" : "Bekliyor"}
    </Badge>
  )
}

/** Hayvan kartı → "Bilgiler": the next due vaccines. */
export function VaccinationsOverview({
  patientId,
  onOpen,
}: {
  patientId: string
  onOpen: () => void
}) {
  const list = useVaccinations(patientId)
  const dues = openDues(list.data ?? [])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Syringe className="size-4 text-primary" /> Aşılar
        </CardTitle>
        <CardDescription>
          {list.data
            ? list.data.length
              ? dues.length
                ? `${dues.length} bekleyen doz`
                : "Bekleyen doz yok"
              : "Henüz aşı kaydı yok"
            : "…"}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={onOpen} className="text-muted-foreground">
            Tümü
          </Button>
        </CardAction>
      </CardHeader>
      {dues.length ? (
        <CardContent className="grid gap-2 text-sm">
          {dues.slice(0, 4).map((v) => {
            const late = daysFromToday(v.nextDueOn!) < 0
            return (
              <div key={v.id} className="flex justify-between gap-3">
                <span className="truncate">{v.name}</span>
                <span
                  className={cn(
                    "shrink-0 tabular-nums",
                    late ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {formatDate(v.nextDueOn)} · {dueText(v.nextDueOn!)}
                </span>
              </div>
            )
          })}
        </CardContent>
      ) : null}
    </Card>
  )
}

/** Hayvan kartı → "Aşılar" (K-046), with sold packages on top (K-050). */
export function AnimalVaccinations({
  patientId,
  species,
}: {
  patientId: string
  species: Species | null
}) {
  const queryClient = useQueryClient()
  const canWrite = useCan("clinical.write")
  const list = useVaccinations(patientId)
  const packages = usePatientPackages(patientId)
  const canSell = useCanSellPackages()
  const [dialog, setDialog] = useState<{ editing?: Vaccination } | null>(null)
  const [deleting, setDeleting] = useState<Vaccination | null>(null)
  const [selling, setSelling] = useState(false)
  const [cancelling, setCancelling] = useState<PatientPackage | null>(null)
  // Finished packages stay listed under the active ones.
  const shownPackages = (packages.data ?? []).filter(
    (p) => p.status === "active" || p.items.some((i) => i.vaccinationId),
  )
  const rows = list.data ?? []
  const dues = openDues(rows)
  const late = dues.filter((v) => daysFromToday(v.nextDueOn!) < 0)
  const next = dues.find((v) => daysFromToday(v.nextDueOn!) >= 0)

  async function run(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn()
      toast.success(ok)
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      await queryClient.invalidateQueries({ queryKey: vaccinationsKey(patientId) })
      queryClient.invalidateQueries({ queryKey: packagesKey(patientId) })
      queryClient.invalidateQueries({ queryKey: INVENTORY_KEY })
      queryClient.invalidateQueries({ queryKey: ["vaccinations", "due"] })
      // A charged shot is a service line and a debt.
      queryClient.invalidateQueries({ queryKey: ["clinical", patientId] })
      queryClient.invalidateQueries({ queryKey: ["finance"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
    }
  }

  const save = (body: VaccinationBody) => {
    const editing = dialog?.editing
    if (!editing)
      return run(() => api.post(`/patients/${patientId}/vaccinations`, body), "Uygulama kaydedildi")
    // The dialog leaves the vaccine and the charge out when editing.
    return run(() => api.patch(`/vaccinations/${editing.id}`, body), "Kayıt güncellendi")
  }

  return (
    <div className="grid gap-4">
      {shownPackages.map((p) => (
        <PackageCard key={p.id} pkg={p} onCancel={canWrite ? () => setCancelling(p) : undefined} />
      ))}
      <Card>
        <CardHeader>
          <CardTitle>Aşı takvimi</CardTitle>
          <CardDescription className="flex flex-wrap gap-x-4 gap-y-1">
            {list.isPending ? (
              "…"
            ) : next || late.length ? (
              <>
                {next ? (
                  <span>
                    Sıradaki: <span className="text-foreground">{next.name}</span> —{" "}
                    {formatDate(next.nextDueOn)} ({dueText(next.nextDueOn!)})
                  </span>
                ) : null}
                {late.length ? (
                  <span className="text-destructive">
                    Gecikmiş: {late.map((v) => `${v.name} (${dueText(v.nextDueOn!)})`).join(", ")}
                  </span>
                ) : null}
              </>
            ) : (
              "Bekleyen doz yok."
            )}
          </CardDescription>
          <CardAction className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" asChild>
              <a href={`/print/patients/${patientId}?doc=vaccines`} target="_blank" rel="noopener">
                <Printer /> Karne yazdır
              </a>
            </Button>
            {canSell ? (
              <Button variant="outline" size="sm" onClick={() => setSelling(true)}>
                <Package /> Paket sat
              </Button>
            ) : null}
            {canWrite ? (
              <Button size="sm" onClick={() => setDialog({})}>
                <Syringe /> Uygulama yap
              </Button>
            ) : null}
          </CardAction>
        </CardHeader>
        <CardContent>
          {list.isPending ? (
            <Skeleton className="h-32" />
          ) : rows.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Aşı</TableHead>
                  <TableHead className="w-28">Yapıldı</TableHead>
                  <TableHead className="w-36">Sonraki doz</TableHead>
                  <TableHead className="hidden md:table-cell">Doz · Lot</TableHead>
                  <TableHead className="hidden lg:table-cell">Yapan</TableHead>
                  <TableHead className="hidden sm:table-cell">Durum</TableHead>
                  {canWrite ? <TableHead className="w-10" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((v) => (
                  <TableRow key={v.id} className={cn(v.superseded && "text-muted-foreground")}>
                    <TableCell className="whitespace-normal">
                      <span className="font-medium">{v.name}</span>
                      {v.package ? (
                        <Badge variant="outline" className="ml-2 font-normal">
                          <Package /> Paketten
                        </Badge>
                      ) : null}
                      {v.inventoryItemName && v.inventoryItemName !== v.name ? (
                        <span className="block text-xs text-muted-foreground">
                          {v.inventoryItemName}
                        </span>
                      ) : null}
                      <span className="block text-xs text-muted-foreground md:hidden">
                        {[doseText(v), v.lotNo].filter(Boolean).join(" · ")}
                      </span>
                      {v.notes ? (
                        <span className="block text-xs text-muted-foreground">{v.notes}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="tabular-nums">{formatDate(v.givenOn)}</TableCell>
                    <TableCell className="tabular-nums">
                      {v.nextDueOn ? formatDate(v.nextDueOn) : "—"}
                      <span className="block sm:hidden">
                        <DueBadge v={v} />
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {[doseText(v), v.lotNo].filter(Boolean).join(" · ") || "—"}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">{v.doctorName ?? "—"}</TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <DueBadge v={v} />
                    </TableCell>
                    {canWrite ? (
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label="Aşı işlemleri">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setDialog({ editing: v })}>
                              <Pencil /> Düzenle
                            </DropdownMenuItem>
                            {v.nextDueOn && !v.superseded ? (
                              <DropdownMenuItem
                                onSelect={() =>
                                  run(
                                    () => api.patch(`/vaccinations/${v.id}`, { nextDueOn: null }),
                                    "Hatırlatma kapatıldı",
                                  )
                                }
                              >
                                <BellOff /> Hatırlatmayı kapat
                              </DropdownMenuItem>
                            ) : null}
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(v)}>
                              <Trash2 /> Sil
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Syringe />
                </EmptyMedia>
                <EmptyTitle>Henüz aşı kaydı yok</EmptyTitle>
                <EmptyDescription>
                  Uygulama yapınca sonraki doz tarihi hesaplanır ve zamanı gelince hatırlatma
                  listesine düşer.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>

      {dialog ? (
        <VaccinationDialog
          key={dialog.editing?.id ?? "new"}
          species={species}
          history={rows}
          packages={packages.data}
          editing={dialog.editing}
          onClose={() => setDialog(null)}
          onSave={save}
        />
      ) : null}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>“{deleting?.name}” kaydı silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Yanlış girilen kayıtlar için. Ücretlendirildiyse hizmet iptal edilir, stoktan düştüyse
              geri eklenir, paketten düştüyse paket kalemi yeniden açılır; aynı aşının önceki
              dozunun hatırlatması yeniden açılır.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                deleting &&
                run(() => api.delete(`/vaccinations/${deleting.id}`), "Aşı kaydı silindi")
              }
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {selling ? (
        <SellPackageDialog
          species={species}
          onClose={() => setSelling(false)}
          onSell={(body) =>
            run(() => api.post(`/patients/${patientId}/packages`, body), "Paket satıldı")
          }
        />
      ) : null}
      <CancelPackageDialog
        pkg={cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={(p) =>
          run(() => api.post(`/patient-packages/${p.id}/cancel`), "Paket iptal edildi")
        }
      />
    </div>
  )
}
