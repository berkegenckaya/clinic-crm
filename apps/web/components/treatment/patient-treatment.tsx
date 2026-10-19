"use client"

import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  TOOTH_FINDING_KINDS,
  type ToothSurface,
} from "@clinic/contracts"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ClipboardList, MoveHorizontal, Plus, Stethoscope, X } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import { Odontogram, OdontogramLegend, type Layers } from "@/components/odontogram"
import { usePatientAppointments } from "@/components/patient-appointments"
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
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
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
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCan, useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import {
  FINDING_LABELS,
  SURFACE_FINDINGS,
  surfacesText,
  type CatalogItem,
  type Finding,
  type PlanItem,
  type TreatmentPlan,
} from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { recentTreatmentIds, rememberTreatment } from "@/lib/recent-treatments"
import type { Member, Patient } from "@/lib/types"
import { AddTreatmentDialog, type AddTreatmentRequest } from "./add-treatment-dialog"
import { FindingDialog } from "./finding-dialog"
import { PlanCard, type PlanActions } from "./plan-card"
import { TreatmentHistory } from "./treatment-history"

type PlanDialogState = { mode: "create" } | { mode: "edit"; plan: TreatmentPlan } | null
const TREATING_ROLES = ["owner", "admin", "doctor"]

/** Active members who can be a plan's responsible doctor, and the current user's membership. */
function useDoctors() {
  const me = useMe()
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const doctors = (members.data ?? []).filter((m) => m.isActive && TREATING_ROLES.includes(m.role))
  const self = doctors.find((m) => m.userId === me.data?.user.id) ?? null
  return { doctors, self }
}

function PlanDialog({
  state,
  onClose,
  onSubmit,
}: {
  state: PlanDialogState
  onClose: () => void
  onSubmit: (v: { name: string; doctorId: string | null }) => Promise<void>
}) {
  const { doctors, self } = useDoctors()
  const [name, setName] = useState(state?.mode === "edit" ? state.plan.name : "")
  // New plans default to the signed-in doctor.
  const [doctorId, setDoctorId] = useState<string | null>(
    state?.mode === "edit" ? state.plan.doctorId : null,
  )
  const doctorValue = doctorId ?? (state?.mode === "create" ? (self?.id ?? "none") : "none")
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open={!!state}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{state?.mode === "edit" ? "Planı düzenle" : "Yeni plan"}</DialogTitle>
        </DialogHeader>
        <form
          id="plan-form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim()) return
            setBusy(true)
            try {
              await onSubmit({
                name: name.trim(),
                doctorId: doctorValue === "none" ? null : doctorValue,
              })
            } finally {
              setBusy(false)
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="p-name">Plan adı</FieldLabel>
              <Input
                id="p-name"
                autoFocus
                value={name}
                placeholder="Örn. Plan A — implant"
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="p-doctor">Sorumlu hekim</FieldLabel>
              <Select value={doctorValue} onValueChange={setDoctorId}>
                <SelectTrigger id="p-doctor" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Belirtilmedi</SelectItem>
                  {doctors.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" form="plan-form" disabled={busy || !name.trim()}>
            {busy ? <Spinner /> : null}
            Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Patient card "Tedavi" tab: odontogram on top, treatment plans below (K-020). */
export function PatientTreatment({ patientId }: { patientId: string }) {
  const queryClient = useQueryClient()
  const canWrite = useCan("clinical.write")
  const canBook = useCan("appointments.write")
  const [booking, setBooking] = useState<TreatmentPlan | null>(null)
  const { self } = useDoctors()
  const [layers, setLayers] = useState<Layers>({ findings: true, treatments: true })
  const [primary, setPrimary] = useState(false)
  const [selection, setSelection] = useState<Map<number, Set<ToothSurface>>>(new Map())
  /** Range mode (or Shift+click) selects every tooth between the last click and this one. */
  const [rangeMode, setRangeMode] = useState(false)
  const [anchor, setAnchor] = useState<number | null>(null)
  const [editingFinding, setEditingFinding] = useState<Finding | null>(null)
  /** Open add dialog, optionally with a treatment already picked. */
  const [adding, setAdding] = useState<{ item: CatalogItem | null } | null>(null)
  const [approveFor, setApproveFor] = useState<{ plan: TreatmentPlan; item: PlanItem } | null>(null)
  // Only rendered after a tooth is selected, so reading storage here cannot cause a hydration mismatch.
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : recentTreatmentIds(),
  )
  const [planDialog, setPlanDialog] = useState<PlanDialogState>(null)
  const [deleting, setDeleting] = useState<TreatmentPlan | null>(null)

  const findingsKey = ["clinical", patientId, "findings"]
  const plansKey = ["clinical", patientId, "plans"]
  const findings = useQuery({
    queryKey: findingsKey,
    queryFn: () => api.get<Finding[]>(`/patients/${patientId}/findings`),
  })
  const plans = useQuery({
    queryKey: plansKey,
    queryFn: () => api.get<TreatmentPlan[]>(`/patients/${patientId}/treatment-plans`),
  })
  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
    enabled: canWrite,
  })

  /** Runs a request, refreshes chart + plans and reports errors as toasts. */
  // Done treatments change findings too, so both lists are always refreshed.
  async function run(_what: "findings" | "plans", fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn()
      if (ok) toast.success(ok)
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["clinical", patientId] })
      queryClient.invalidateQueries({ queryKey: ["treatment-items"] })
      queryClient.invalidateQueries({ queryKey: ["appointments", "unscheduled-plans"] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
    }
  }

  const toggleTooth = (t: number, shift: boolean) => {
    const chart = primary ? PRIMARY_TEETH : PERMANENT_TEETH
    const row = chart.upper.includes(t) ? chart.upper : chart.lower
    const from = anchor === null ? -1 : row.indexOf(anchor)
    setAnchor(t)
    if ((shift || rangeMode) && from !== -1 && anchor !== t) {
      const to = row.indexOf(t)
      const span = row.slice(Math.min(from, to), Math.max(from, to) + 1)
      setSelection((cur) => {
        const next = new Map(cur)
        for (const tooth of span) if (!next.has(tooth)) next.set(tooth, new Set())
        return next
      })
      return
    }
    setSelection((cur) => {
      const next = new Map(cur)
      if (next.has(t)) next.delete(t)
      else next.set(t, new Set())
      return next
    })
  }
  const clearSelection = () => {
    setSelection(new Map())
    setAnchor(null)
  }
  const toggleSurface = (t: number, s: ToothSurface) =>
    setSelection((cur) => {
      const next = new Map(cur)
      const surfaces = new Set(next.get(t))
      if (surfaces.has(s)) surfaces.delete(s)
      else surfaces.add(s)
      next.set(t, surfaces)
      return next
    })
  const selectedTeeth = [...selection.keys()].sort((a, b) => a - b)
  const selectedSurfaces = [...new Set([...selection.values()].flatMap((s) => [...s]))]

  const addFinding = (kind: (typeof TOOTH_FINDING_KINDS)[number]) =>
    run(
      "findings",
      () =>
        Promise.all(
          selectedTeeth.map((tooth) =>
            api.post(`/patients/${patientId}/findings`, {
              tooth,
              kind,
              surfaces: SURFACE_FINDINGS.has(kind) ? [...(selection.get(tooth) ?? [])] : [],
            }),
          ),
        ).then(() => clearSelection()),
      "Bulgu eklendi",
    )

  const allPlans = plans.data ?? []
  const appointments = usePatientAppointments(patientId, canBook)
  const hasUpcoming = (appointments.list.data ?? []).some(
    (a) => a.status === "scheduled" && Date.parse(a.endsAt) > appointments.now,
  )
  const needsBooking = (p: TreatmentPlan) =>
    canBook &&
    !!appointments.list.data &&
    !hasUpcoming &&
    p.status === "approved" &&
    p.items.some((i) => i.status === "planned")
  const openPlans = allPlans.filter((p) => p.status !== "rejected")
  const defaultPlan = openPlans.findLast((p) => p.status === "draft") ?? openPlans.at(-1) ?? null
  const items: PlanItem[] = allPlans.filter((p) => p.status !== "rejected").flatMap((p) => p.items)

  async function addTreatment(r: AddTreatmentRequest) {
    const ok = await run(
      "plans",
      async () => {
        const planId =
          r.planId ??
          (
            await api.post<TreatmentPlan>(`/patients/${patientId}/treatment-plans`, {
              name: `Tedavi planı ${allPlans.length + 1}`,
              doctorId: self?.id,
            })
          ).id
        await api.post(`/treatment-plans/${planId}/items`, {
          catalogId: r.catalogId,
          teeth: r.teeth,
          surfaces: r.surfaces,
          jaw: r.jaw,
          price: r.price,
          done: r.done,
        })
      },
      r.done ? "Tedavi yapıldı olarak kaydedildi" : "Tedavi plana eklendi",
    )
    if (ok) {
      rememberTreatment(r.catalogId)
      setRecentIds(recentTreatmentIds())
      setAdding(null)
      clearSelection()
    }
  }

  const actions: PlanActions = {
    setStatus: (plan, status) =>
      run(
        "plans",
        () => api.patch(`/treatment-plans/${plan.id}`, { status, version: plan.version }),
        status === "approved"
          ? "Hasta planı kabul etti"
          : status === "rejected"
            ? "Plan kabul edilmedi olarak işaretlendi"
            : "Plan teklife geri alındı",
      ),
    edit: (plan) => setPlanDialog({ mode: "edit", plan }),
    remove: (plan) => setDeleting(plan),
    setItemStatus: (item, status) => {
      const plan = allPlans.find((p) => p.id === item.planId)
      // Marking done needs an approved plan: ask once instead of failing.
      if (status === "done" && plan?.status === "draft") return setApproveFor({ plan, item })
      return run("plans", () => api.patch(`/treatment-plan-items/${item.id}`, { status }))
    },
    setItemPrice: (item, v) =>
      run("plans", () => api.patch(`/treatment-plan-items/${item.id}`, v), "Fiyat güncellendi"),
    discount: (plan, input) =>
      run(
        "plans",
        () => api.post(`/treatment-plans/${plan.id}/discount`, input),
        "İndirim uygulandı",
      ),
    removeItem: (item) => run("plans", () => api.delete(`/treatment-plan-items/${item.id}`)),
  }

  // One-click treatments: this browser's recent ones, else the first tooth-level entries.
  const toothCatalog = (catalog.data ?? []).filter(
    (c) => c.scope === "tooth" || c.scope === "surface",
  )
  const quick = [
    ...recentIds.flatMap((id) => toothCatalog.filter((c) => c.id === id)),
    ...toothCatalog.filter((c) => c.effect && !recentIds.includes(c.id)),
  ].slice(0, 5)

  const layerValue = [layers.findings && "findings", layers.treatments && "treatments"].filter(
    Boolean,
  ) as string[]

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Diş şeması</CardTitle>
          <CardDescription>
            {canWrite
              ? "Diş seçmek için dişe, yüzey seçmek için alttaki/üstteki daireye tıklayın. Köprü gibi ardışık dişler için Shift ile tıklayın ya da “Aralık seç”i açın."
              : "Mevcut durum ve planlanan tedaviler."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="multiple"
              variant="outline"
              size="sm"
              value={layerValue}
              onValueChange={(v) =>
                setLayers({
                  findings: v.includes("findings"),
                  treatments: v.includes("treatments"),
                })
              }
            >
              <ToggleGroupItem value="findings">Mevcut durum</ToggleGroupItem>
              <ToggleGroupItem value="treatments">Tedaviler</ToggleGroupItem>
            </ToggleGroup>
            <Toggle
              variant="outline"
              size="sm"
              pressed={primary}
              onPressedChange={(p) => {
                setPrimary(p)
                clearSelection()
              }}
            >
              Süt dişleri
            </Toggle>
            {canWrite ? (
              <Toggle
                variant="outline"
                size="sm"
                pressed={rangeMode}
                onPressedChange={setRangeMode}
                title="İlk ve son dişe tıklayın; aradakiler de seçilir"
              >
                <MoveHorizontal /> Aralık seç
              </Toggle>
            ) : null}
          </div>
          {findings.isPending || plans.isPending ? (
            <Skeleton className="h-56" />
          ) : (
            <Odontogram
              findings={findings.data ?? []}
              items={items}
              layers={layers}
              primary={primary}
              selection={selection}
              onToggleTooth={canWrite ? toggleTooth : undefined}
              onToggleSurface={canWrite ? toggleSurface : undefined}
            />
          )}
          <OdontogramLegend layers={layers} />
          {canWrite && selection.size ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2 pl-3">
              <span className="mr-auto text-sm">
                <span className="text-muted-foreground">Seçili: </span>
                {selectedTeeth
                  .map((t) => {
                    const s = selection.get(t)
                    return s?.size ? `${t} (${surfacesText([...s])})` : String(t)
                  })
                  .join(", ")}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline">
                    <Stethoscope /> Bulgu ekle
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Mevcut durum</DropdownMenuLabel>
                  {TOOTH_FINDING_KINDS.map((k) => (
                    <DropdownMenuItem key={k} onSelect={() => addFinding(k)}>
                      {FINDING_LABELS[k]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button size="sm" onClick={() => setAdding({ item: null })}>
                <Plus /> Tedavi ekle
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Seçimi temizle"
                onClick={() => clearSelection()}
              >
                <X />
              </Button>
              {quick.length ? (
                <div className="flex w-full flex-wrap items-center gap-1.5 border-t pt-2">
                  <span className="mr-1 text-xs text-muted-foreground">Hızlı ekle:</span>
                  {quick.map((c) => (
                    <Button
                      key={c.id}
                      size="sm"
                      variant="secondary"
                      className="h-7 rounded-full px-3 text-xs"
                      onClick={() => setAdding({ item: c })}
                    >
                      {c.name}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-1">
          <TreatmentHistory plans={allPlans} teeth={selectedTeeth} />
          <Card className="content-start">
            <CardHeader>
              <CardTitle>Mevcut durum</CardTitle>
              <CardDescription>Muayenede görülen bulgular.</CardDescription>
            </CardHeader>
            <CardContent>
              {findings.data?.length ? (
                <ul className="divide-y text-sm">
                  {findings.data.map((f) => {
                    const body = (
                      <>
                        <span className="w-8 font-medium tabular-nums">{f.tooth}</span>
                        <span className="min-w-0 flex-1">
                          {FINDING_LABELS[f.kind]}
                          {f.surfaces.length ? (
                            <span className="text-muted-foreground">
                              {" "}
                              · {surfacesText(f.surfaces)}
                            </span>
                          ) : null}
                          {f.notes ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {f.notes}
                            </span>
                          ) : null}
                        </span>
                      </>
                    )
                    return (
                      <li key={f.id}>
                        {canWrite ? (
                          <button
                            type="button"
                            className="flex w-full items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-accent"
                            aria-label={`${f.tooth} numaralı dişteki bulguyu düzenle`}
                            onClick={() => setEditingFinding(f)}
                          >
                            {body}
                          </button>
                        ) : (
                          <div className="flex items-center gap-3 px-1 py-2">{body}</div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Kayıtlı bulgu yok.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-4 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-lg font-semibold">Tedavi planları</h2>
            {canWrite ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setAdding({ item: null })}>
                  <Plus /> Tedavi ekle
                </Button>
                <Button size="sm" onClick={() => setPlanDialog({ mode: "create" })}>
                  <ClipboardList /> Yeni plan
                </Button>
              </>
            ) : null}
          </div>
          {plans.isPending ? (
            <Skeleton className="h-40" />
          ) : allPlans.length ? (
            [...allPlans]
              .reverse()
              .map((p) => (
                <PlanCard
                  key={p.id}
                  plan={p}
                  canWrite={canWrite}
                  actions={actions}
                  onBook={needsBooking(p) ? () => setBooking(p) : undefined}
                />
              ))
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ClipboardList />
                </EmptyMedia>
                <EmptyTitle>Tedavi planı yok</EmptyTitle>
                <EmptyDescription>
                  Şemadan diş seçip tedavi ekleyin; plan otomatik oluşturulur. Hastaya alternatif
                  sunmak için birden fazla plan hazırlayabilirsiniz.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </div>

      {booking ? (
        <PatientBooking
          patientId={patientId}
          doctorId={booking.doctorId}
          onClose={() => setBooking(null)}
        />
      ) : null}

      <FindingDialog
        finding={editingFinding}
        onClose={() => setEditingFinding(null)}
        onSave={async (f, change) => {
          const ok = await run(
            "findings",
            () => api.patch(`/findings/${f.id}`, change),
            "Bulgu güncellendi",
          )
          if (ok) setEditingFinding(null)
          return ok
        }}
        onDelete={(f) => {
          setEditingFinding(null)
          void run("findings", () => api.delete(`/findings/${f.id}`), "Bulgu silindi")
        }}
      />

      {adding ? (
        <AddTreatmentDialog
          open
          onOpenChange={(o) => !o && setAdding(null)}
          initialItem={adding.item}
          catalog={catalog.data ?? []}
          plans={allPlans}
          defaultPlanId={defaultPlan?.id ?? null}
          teeth={selectedTeeth}
          surfaces={selectedSurfaces}
          onSubmit={addTreatment}
        />
      ) : null}

      {planDialog ? (
        <PlanDialog
          key={planDialog.mode === "edit" ? planDialog.plan.id : "create"}
          state={planDialog}
          onClose={() => setPlanDialog(null)}
          onSubmit={async (v) => {
            const ok = await run(
              "plans",
              () =>
                planDialog.mode === "edit"
                  ? api.patch(`/treatment-plans/${planDialog.plan.id}`, {
                      name: v.name,
                      doctorId: v.doctorId,
                      version: planDialog.plan.version,
                    })
                  : api.post(`/patients/${patientId}/treatment-plans`, {
                      name: v.name,
                      doctorId: v.doctorId ?? undefined,
                    }),
              planDialog.mode === "edit" ? "Plan güncellendi" : "Plan oluşturuldu",
            )
            if (ok) setPlanDialog(null)
          }}
        />
      ) : null}

      <AlertDialog open={!!approveFor} onOpenChange={(o) => !o && setApproveFor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hasta “{approveFor?.plan.name}” planını kabul etti mi?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tedaviyi yapıldı olarak işaretlemek için plan &ldquo;kabul etti&rdquo; durumuna geçer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const a = approveFor
                if (!a) return
                void run(
                  "plans",
                  async () => {
                    await api.patch(`/treatment-plans/${a.plan.id}`, {
                      status: "approved",
                      version: a.plan.version,
                    })
                    await api.patch(`/treatment-plan-items/${a.item.id}`, { status: "done" })
                  },
                  "Plan kabul edildi, tedavi yapıldı olarak işaretlendi",
                )
              }}
            >
              Kabul etti, işaretle
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>“{deleting?.name}” silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Plandaki tüm kalemler silinir. Yapılmış tedavi içeren planlar silinemez.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                deleting &&
                run("plans", () => api.delete(`/treatment-plans/${deleting.id}`), "Plan silindi")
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

/** Booking dialog for this patient; the picker needs the patient's name and phone. */
function PatientBooking({
  patientId,
  doctorId,
  onClose,
}: {
  patientId: string
  doctorId: string | null
  onClose: () => void
}) {
  const patient = useQuery({
    queryKey: ["patients", "detail", patientId],
    queryFn: () => api.get<Patient>(`/patients/${patientId}`),
  })
  if (!patient.data) return null
  return <BookAppointmentDialog patient={patient.data} doctorId={doctorId} onClose={onClose} />
}
