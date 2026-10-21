"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Ban, ClipboardList, MoreHorizontal, Plus, Stethoscope } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import type { Species } from "@clinic/contracts"
import { CatalogPicker } from "@/components/treatment/add-treatment-dialog"
import { PlanCard, type PlanActions } from "@/components/treatment/plan-card"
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useDoctors } from "@/hooks/use-doctors"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import {
  formatMoney,
  itemNet,
  moneyInput,
  parseMoney,
  type CatalogItem,
  type PlanItem,
  type TreatmentPlan,
} from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { formatDate } from "@/lib/format"

/** Catalogue names offered as one-click buttons (the default vet catalogue). */
const QUICK: Record<"common" | "cat" | "dog", string[]> = {
  common: ["Muayene", "Kuduz aşısı", "İç parazit uygulaması", "Dış parazit uygulaması"],
  cat: ["Karma aşı (kedi)"],
  dog: ["Karma aşı (köpek)"],
}

function quickItems(catalog: CatalogItem[], species: Species | null) {
  const names = [
    "Muayene",
    ...(species === "cat" ? QUICK.cat : species === "dog" ? QUICK.dog : []),
    ...QUICK.common.slice(1),
  ]
  return names.flatMap((n) => catalog.filter((c) => c.isActive && c.name === n))
}

/** Catalogue entry + price, then "Ekle". Shared by the services card and offers. */
function ServiceAdder({
  catalog,
  quick = [],
  doctor,
  submitLabel,
  onAdd,
}: {
  catalog: CatalogItem[]
  quick?: CatalogItem[]
  /** Who performed it (services only). */
  doctor?: {
    value: string
    options: { id: string; fullName: string }[]
    onChange: (v: string) => void
  }
  submitLabel: string
  onAdd: (v: { catalogId: string; price: number; doctorId?: string }) => Promise<boolean>
}) {
  const [item, setItem] = useState<CatalogItem | null>(null)
  const [price, setPrice] = useState("")
  const [busy, setBusy] = useState(false)
  const uid = useId()
  const pick = (c: CatalogItem) => {
    setItem(c)
    setPrice(moneyInput(c.price))
  }
  // Empty price is ₺0 (a free check-up); only malformed input blocks saving.
  const amount = price.trim() === "" ? 0 : parseMoney(price)

  async function add() {
    if (!item || amount === null) return
    setBusy(true)
    const ok = await onAdd({ catalogId: item.id, price: amount, doctorId: doctor?.value })
    setBusy(false)
    if (ok) {
      setItem(null)
      setPrice("")
    }
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end">
        <Field>
          <FieldLabel htmlFor="t-catalog">Hizmet</FieldLabel>
          <CatalogPicker
            catalog={catalog.filter((c) => c.isActive)}
            value={item}
            onChange={pick}
            noun="Hizmet"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-price`}>Fiyat (₺)</FieldLabel>
          <Input
            id={`${uid}-price`}
            inputMode="decimal"
            placeholder="0"
            value={price}
            aria-invalid={amount === null}
            onChange={(e) => setPrice(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void add()}
          />
        </Field>
        <Button onClick={add} disabled={!item || amount === null || busy}>
          {busy ? <Spinner /> : <Plus />} {submitLabel}
        </Button>
      </div>
      {doctor && doctor.options.length > 1 ? (
        <Field className="sm:max-w-xs">
          <FieldLabel htmlFor={`${uid}-doctor`}>Yapan</FieldLabel>
          <Select value={doctor.value} onValueChange={doctor.onChange}>
            <SelectTrigger id={`${uid}-doctor`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {doctor.options.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      {quick.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Hızlı:</span>
          {quick.map((c) => (
            <Button
              key={c.id}
              type="button"
              variant={item?.id === c.id ? "default" : "secondary"}
              size="sm"
              className="h-7 rounded-full px-3 text-xs"
              onClick={() => pick(c)}
            >
              {c.name}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Hayvan kartı → "Hizmetler" (K-045): services are added as done today and
 * listed by date; offers (plans) are prepared only when the owner needs one.
 */
export function AnimalServices({
  patientId,
  species,
}: {
  patientId: string
  species: Species | null
}) {
  const queryClient = useQueryClient()
  const canWrite = useCan("clinical.write")
  const { doctors, self } = useDoctors()
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<TreatmentPlan | null>(null)
  const [deleting, setDeleting] = useState<TreatmentPlan | null>(null)

  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
    enabled: canWrite,
  })
  const done = useQuery({
    queryKey: ["clinical", patientId, "services"],
    queryFn: () =>
      api.get<PlanItem[]>(`/treatment-plan-items${qs({ patientId, status: "done", limit: 500 })}`),
  })
  const plans = useQuery({
    queryKey: ["clinical", patientId, "plans"],
    queryFn: () => api.get<TreatmentPlan[]>(`/patients/${patientId}/treatment-plans`),
  })

  /** Runs a request, refreshes services, plans and money, reports errors as toasts. */
  async function run(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn()
      if (ok) toast.success(ok)
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["clinical", patientId] })
      queryClient.invalidateQueries({ queryKey: ["finance"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      queryClient.invalidateQueries({ queryKey: ["treatment-items"] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
    }
  }

  const allPlans = plans.data ?? []
  const actions: PlanActions = {
    setStatus: (plan, status) =>
      run(
        () => api.patch(`/treatment-plans/${plan.id}`, { status, version: plan.version }),
        status === "approved"
          ? "Sahibi teklifi kabul etti"
          : status === "rejected"
            ? "Teklif kabul edilmedi olarak işaretlendi"
            : "Teklif taslağa alındı",
      ),
    edit: (plan) => setRenaming(plan),
    remove: (plan) => setDeleting(plan),
    setItemStatus: (item, status) => {
      const plan = allPlans.find((p) => p.id === item.planId)
      return run(async () => {
        // Doing an offered service means the owner accepted the offer.
        if (status === "done" && plan?.status === "draft")
          await api.patch(`/treatment-plans/${plan.id}`, {
            status: "approved",
            version: plan.version,
          })
        await api.patch(`/treatment-plan-items/${item.id}`, { status })
      })
    },
    setItemPrice: (item, v) =>
      run(() => api.patch(`/treatment-plan-items/${item.id}`, v), "Fiyat güncellendi"),
    discount: (plan, input) =>
      run(() => api.post(`/treatment-plans/${plan.id}/discount`, input), "İndirim uygulandı"),
    removeItem: (item) => run(() => api.delete(`/treatment-plan-items/${item.id}`)),
  }

  const items = [...(done.data ?? [])].sort((a, b) =>
    (b.doneAt ?? "").localeCompare(a.doneAt ?? ""),
  )
  const total = items.reduce((s, i) => s + itemNet(i), 0)
  const performer = doctorId ?? self?.id ?? doctors[0]?.id ?? ""
  const activeCatalog = catalog.data ?? []

  return (
    <div className="grid gap-4">
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Hizmet ekle</CardTitle>
            <CardDescription>Bugün yapıldı olarak kaydedilir ve hesaba yansır.</CardDescription>
          </CardHeader>
          <CardContent>
            {catalog.isPending ? (
              <Skeleton className="h-10" />
            ) : (
              <ServiceAdder
                catalog={activeCatalog}
                quick={quickItems(activeCatalog, species)}
                doctor={{
                  value: performer,
                  options: doctors.map((d) => ({ id: d.id, fullName: d.fullName })),
                  onChange: setDoctorId,
                }}
                submitLabel="Ekle"
                onAdd={(v) =>
                  run(
                    () =>
                      api.post(`/patients/${patientId}/services`, {
                        catalogId: v.catalogId,
                        price: v.price,
                        ...(v.doctorId ? { doctorId: v.doctorId } : {}),
                      }),
                    "Hizmet eklendi",
                  )
                }
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Yapılan hizmetler</CardTitle>
          <CardDescription>
            {items.length ? `${items.length} kayıt · ${formatMoney(total)}` : "Kayıt yok"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {done.isPending ? (
            <Skeleton className="h-32" />
          ) : items.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Tarih</TableHead>
                  <TableHead>Hizmet</TableHead>
                  <TableHead className="hidden sm:table-cell">Yapan</TableHead>
                  <TableHead className="text-right">Tutar</TableHead>
                  {canWrite ? <TableHead className="w-10" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="tabular-nums">{formatDate(i.doneAt)}</TableCell>
                    <TableCell className="whitespace-normal">
                      {i.name}
                      <span className="block text-xs text-muted-foreground sm:hidden">
                        {i.doneByName ?? ""}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {i.doneByName ?? "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(itemNet(i))}
                    </TableCell>
                    {canWrite ? (
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label="Hizmet işlemleri">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() =>
                                run(
                                  () =>
                                    api.patch(`/treatment-plan-items/${i.id}`, {
                                      status: "cancelled",
                                    }),
                                  "Hizmet iptal edildi",
                                )
                              }
                            >
                              <Ban /> İptal et
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="sm:hidden">
                    Toplam
                  </TableCell>
                  <TableCell colSpan={3} className="hidden sm:table-cell">
                    Toplam
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell>
                  {canWrite ? <TableCell /> : null}
                </TableRow>
              </TableFooter>
            </Table>
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Stethoscope />
                </EmptyMedia>
                <EmptyTitle>Henüz hizmet yok</EmptyTitle>
                <EmptyDescription>
                  Muayene, aşı ve diğer işlemler burada listelenir.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-2 pt-2">
        <div>
          <h2 className="font-semibold">Teklifler</h2>
          <p className="text-sm text-muted-foreground">
            Ameliyat gibi önceden fiyat verilen işler için; yazdırılıp sahibine imzalatılabilir.
          </p>
        </div>
        {canWrite ? (
          <Button
            variant="outline"
            onClick={() =>
              run(
                () =>
                  api.post(`/patients/${patientId}/treatment-plans`, {
                    name: `Teklif ${allPlans.length + 1}`,
                    ...(self ? { doctorId: self.id } : {}),
                  }),
                "Teklif oluşturuldu",
              )
            }
          >
            <ClipboardList /> Teklif hazırla
          </Button>
        ) : null}
      </div>
      {[...allPlans].reverse().map((p) => (
        <div key={p.id} className="grid gap-2">
          <PlanCard plan={p} canWrite={canWrite} actions={actions} />
          {canWrite && p.status !== "rejected" ? (
            <Card className="py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-sm">“{p.name}” teklifine hizmet ekle</CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <ServiceAdder
                  catalog={activeCatalog}
                  submitLabel="Teklife ekle"
                  onAdd={(v) =>
                    run(
                      () =>
                        api.post(`/treatment-plans/${p.id}/items`, {
                          catalogId: v.catalogId,
                          price: v.price,
                        }),
                      "Teklife eklendi",
                    )
                  }
                />
              </CardContent>
            </Card>
          ) : null}
        </div>
      ))}

      {renaming ? (
        <RenameDialog
          key={renaming.id}
          plan={renaming}
          onClose={() => setRenaming(null)}
          onSave={(plan, name) =>
            run(
              () => api.patch(`/treatment-plans/${plan.id}`, { name, version: plan.version }),
              "Teklif güncellendi",
            ).then((ok) => ok && setRenaming(null))
          }
        />
      ) : null}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>“{deleting?.name}” silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Teklifteki tüm kalemler silinir. Yapılmış hizmet içeren teklifler silinemez.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                deleting &&
                run(() => api.delete(`/treatment-plans/${deleting.id}`), "Teklif silindi")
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

function RenameDialog({
  plan,
  onClose,
  onSave,
}: {
  plan: TreatmentPlan
  onClose: () => void
  onSave: (plan: TreatmentPlan, name: string) => void
}) {
  const [name, setName] = useState(plan.name)
  return (
    <AlertDialog open onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Teklifi yeniden adlandır</AlertDialogTitle>
        </AlertDialogHeader>
        <Input
          aria-label="Teklif adı"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
        />
        <AlertDialogFooter>
          <AlertDialogCancel>Vazgeç</AlertDialogCancel>
          <Button disabled={!name.trim()} onClick={() => onSave(plan, name.trim())}>
            Kaydet
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
