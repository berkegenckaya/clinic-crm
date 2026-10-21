"use client"

import { ANAMNESIS_ALLERGIES, ANAMNESIS_CONDITIONS, type AnamnesisData } from "@clinic/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { History, HeartPulse, Pencil, TriangleAlert } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import {
  ALLERGY_LABELS,
  anamnesisAlerts,
  CONDITION_LABELS,
  EMPTY_ANAMNESIS,
  HABIT_LABELS,
  type AnamnesisFlag,
} from "@/lib/anamnesis"
import { errorMessage } from "@/lib/errors"
import { formatDateTime } from "@/lib/format"
import type { AnamnesisRecord } from "@/lib/types"
import { useVertical } from "@/components/vertical-provider"
import { cn } from "@/lib/utils"

export const anamnesisKey = (patientId: string) => ["anamnesis", patientId]

/** Never asked in vet clinics: the form is dental (K-044); the query stays pending. */
export function useAnamnesis(patientId: string, enabled = true) {
  const dental = useVertical() === "dental"
  return useQuery({
    queryKey: anamnesisKey(patientId),
    queryFn: () =>
      api
        .get<{ current: AnamnesisRecord | null }>(`/patients/${patientId}/anamnesis`)
        .then((r) => r.current),
    enabled: enabled && dental,
  })
}

/** Red/amber chips for the patient header; nothing while loading. */
export function AnamnesisAlerts({ patientId }: { patientId: string }) {
  const anamnesis = useAnamnesis(patientId)
  if (anamnesis.isPending || anamnesis.isError) return null
  if (!anamnesis.data)
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Anamnez alınmadı
      </Badge>
    )
  return anamnesisAlerts(anamnesis.data.data).map((a) => (
    <Badge
      key={a.label}
      variant="outline"
      className={cn(
        "max-w-64 gap-1 truncate",
        a.level === "danger"
          ? "border-destructive/50 bg-destructive/10 text-destructive"
          : "border-chart-3/50 text-chart-3",
      )}
    >
      {a.level === "danger" ? <TriangleAlert className="size-3" /> : null}
      {a.label}
    </Badge>
  ))
}

export function PatientAnamnesis({ patientId }: { patientId: string }) {
  const canWrite = useCan("patients.write")
  const anamnesis = useAnamnesis(patientId)
  const [editing, setEditing] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  if (anamnesis.isPending) return <Skeleton className="h-80" />
  if (anamnesis.isError)
    return <p className="text-sm text-destructive">{errorMessage(anamnesis.error)}</p>

  const current = anamnesis.data
  if (editing)
    return (
      <AnamnesisForm
        patientId={patientId}
        initial={current?.data ?? EMPTY_ANAMNESIS}
        onDone={() => setEditing(false)}
      />
    )

  if (!current)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HeartPulse />
          </EmptyMedia>
          <EmptyTitle>Anamnez alınmadı</EmptyTitle>
          <EmptyDescription>
            Hastalıklar, alerjiler ve kullandığı ilaçlar tedavi öncesi kaydedilmeli.
          </EmptyDescription>
        </EmptyHeader>
        {canWrite ? (
          <EmptyContent>
            <Button onClick={() => setEditing(true)}>Anamnez al</Button>
          </EmptyContent>
        ) : null}
      </Empty>
    )

  return (
    <>
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1.5">
            <CardTitle>Anamnez</CardTitle>
            <CardDescription>
              Son güncelleme {formatDateTime(current.createdAt)}
              {current.recordedByName ? ` · ${current.recordedByName}` : ""}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
              <History /> Geçmiş
            </Button>
            {canWrite ? (
              <Button size="sm" onClick={() => setEditing(true)}>
                <Pencil /> Güncelle
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <AnamnesisSummary data={current.data} />
        </CardContent>
      </Card>
      <AnamnesisHistory patientId={patientId} open={historyOpen} onOpenChange={setHistoryOpen} />
    </>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-line">{children || "—"}</dd>
    </div>
  )
}

/** Read-only view; also used for past versions. */
export function AnamnesisSummary({ data }: { data: AnamnesisData }) {
  const alerts = anamnesisAlerts(data)
  const flags = (Object.keys(HABIT_LABELS) as AnamnesisFlag[]).filter((k) => data[k])
  return (
    <div className="grid gap-5">
      {alerts.length ? (
        <div className="flex flex-wrap gap-1.5">
          {alerts.map((a) => (
            <Badge
              key={a.label}
              variant="outline"
              className={cn(
                a.level === "danger"
                  ? "border-destructive/50 bg-destructive/10 text-destructive"
                  : "border-chart-3/50 text-chart-3",
              )}
            >
              {a.label}
            </Badge>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Dikkat gerektiren bir durum belirtilmedi.</p>
      )}
      <dl className="grid gap-3">
        <Row label="Sistemik hastalıklar">
          {[
            ...data.conditions.map((c) => CONDITION_LABELS[c]),
            ...(data.otherConditions ? [data.otherConditions] : []),
          ].join(", ")}
        </Row>
        <Row label="Alerjiler">
          {[
            ...data.allergies.map((a) => ALLERGY_LABELS[a]),
            ...(data.otherAllergies ? [data.otherAllergies] : []),
          ].join(", ")}
        </Row>
        <Row label="Kullandığı ilaçlar">{data.medications}</Row>
        <Row label="Diğer">{flags.map((k) => HABIT_LABELS[k]).join(", ")}</Row>
        <Row label="Geçirdiği ameliyatlar">{data.surgeries}</Row>
        <Row label="Not">{data.notes}</Row>
      </dl>
    </div>
  )
}

function CheckGrid<T extends string>({
  name,
  options,
  labels,
  value,
  onChange,
}: {
  name: string
  options: readonly T[]
  labels: Record<T, string>
  value: T[]
  onChange: (v: T[]) => void
}) {
  return (
    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {options.map((o) => (
        <Field key={o} orientation="horizontal">
          <Checkbox
            id={`${name}-${o}`}
            checked={value.includes(o)}
            onCheckedChange={(c) =>
              onChange(c === true ? [...value, o] : value.filter((x) => x !== o))
            }
          />
          <FieldLabel htmlFor={`${name}-${o}`} className="font-normal">
            {labels[o]}
          </FieldLabel>
        </Field>
      ))}
    </div>
  )
}

function AnamnesisForm({
  patientId,
  initial,
  onDone,
}: {
  patientId: string
  initial: AnamnesisData
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [d, setD] = useState<AnamnesisData>(initial)
  const set = <K extends keyof AnamnesisData>(k: K, v: AnamnesisData[K]) =>
    setD((prev) => ({ ...prev, [k]: v }))
  const text = (
    k: "otherConditions" | "otherAllergies" | "medications" | "surgeries" | "notes",
  ) => ({
    id: `an-${k}`,
    value: d[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => set(k, e.target.value || undefined),
  })

  const save = useMutation({
    mutationFn: () => api.post<AnamnesisRecord>(`/patients/${patientId}/anamnesis`, d),
    onSuccess: (record) => {
      queryClient.setQueryData(anamnesisKey(patientId), record)
      queryClient.invalidateQueries({ queryKey: ["anamnesis-history", patientId] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
      toast.success("Anamnez kaydedildi")
      onDone()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Anamnez</CardTitle>
        <CardDescription>
          Her kayıt yeni bir sürüm olarak saklanır; önceki sürümler “Geçmiş” bölümünde görünür.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <FieldGroup>
            <FieldSet>
              <FieldLegend>Sistemik hastalıklar</FieldLegend>
              <CheckGrid
                name="cond"
                options={ANAMNESIS_CONDITIONS}
                labels={CONDITION_LABELS}
                value={d.conditions}
                onChange={(v) => set("conditions", v)}
              />
              <Field>
                <FieldLabel htmlFor="an-otherConditions">Diğer hastalıklar</FieldLabel>
                <Textarea rows={2} maxLength={1000} {...text("otherConditions")} />
              </Field>
            </FieldSet>

            <FieldSet>
              <FieldLegend>Alerjiler</FieldLegend>
              <CheckGrid
                name="allergy"
                options={ANAMNESIS_ALLERGIES}
                labels={ALLERGY_LABELS}
                value={d.allergies}
                onChange={(v) => set("allergies", v)}
              />
              <Field>
                <FieldLabel htmlFor="an-otherAllergies">Diğer alerjiler / ayrıntı</FieldLabel>
                <Textarea rows={2} maxLength={500} {...text("otherAllergies")} />
              </Field>
            </FieldSet>

            <FieldSet>
              <FieldLegend>İlaçlar ve alışkanlıklar</FieldLegend>
              <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                {(Object.keys(HABIT_LABELS) as AnamnesisFlag[]).map((k) => (
                  <Field key={k} orientation="horizontal">
                    <Checkbox
                      id={`an-${k}`}
                      checked={d[k]}
                      onCheckedChange={(c) => set(k, c === true)}
                    />
                    <FieldLabel htmlFor={`an-${k}`} className="font-normal">
                      {HABIT_LABELS[k]}
                    </FieldLabel>
                  </Field>
                ))}
              </div>
              <Field>
                <FieldLabel htmlFor="an-medications">Kullandığı ilaçlar</FieldLabel>
                <Textarea
                  rows={2}
                  maxLength={1000}
                  placeholder="İlaç adı, doz…"
                  {...text("medications")}
                />
              </Field>
            </FieldSet>

            <Field>
              <FieldLabel htmlFor="an-surgeries">
                Geçirdiği ameliyatlar / hastane yatışları
              </FieldLabel>
              <Textarea rows={2} maxLength={1000} {...text("surgeries")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="an-notes">Not</FieldLabel>
              <Textarea rows={3} maxLength={2000} {...text("notes")} />
            </Field>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onDone}>
                Vazgeç
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? <Spinner /> : null} Kaydet
              </Button>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function AnamnesisHistory({
  patientId,
  open,
  onOpenChange,
}: {
  patientId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const history = useQuery({
    queryKey: ["anamnesis-history", patientId],
    queryFn: () => api.get<AnamnesisRecord[]>(`/patients/${patientId}/anamnesis/history`),
    enabled: open,
  })
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Anamnez geçmişi</SheetTitle>
          <SheetDescription>En yeni sürüm en üstte.</SheetDescription>
        </SheetHeader>
        <div className="grid gap-6 px-4 pb-6">
          {history.isPending ? <Skeleton className="h-40" /> : null}
          {history.data?.map((v, i) => (
            <section key={v.id} className="grid gap-3 border-b pb-6 last:border-0">
              <h3 className="text-sm font-medium">
                {formatDateTime(v.createdAt)}
                {v.recordedByName ? ` · ${v.recordedByName}` : ""}
                {i === 0 ? (
                  <Badge variant="secondary" className="ml-2">
                    Güncel
                  </Badge>
                ) : null}
              </h3>
              <AnamnesisSummary data={v.data} />
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  )
}
