"use client"

import { useQuery } from "@tanstack/react-query"
import type { ClinicalVisit, LabResult, Prescription, Vaccination } from "@clinic/contracts"
import { useParams, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { AnamnesisSummary, useAnamnesis } from "@/components/anamnesis/patient-anamnesis"
import { useVertical } from "@/components/vertical-provider"
import { Odontogram } from "@/components/odontogram"
import { Spinner } from "@/components/ui/spinner"
import { useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { addDays, STATUS_LABELS } from "@/lib/calendar"
import {
  FINDING_LABELS,
  formatMoney,
  itemNet,
  ITEM_STATUS_LABELS,
  itemLocation,
  PLAN_STATUS_LABELS,
  surfacesText,
  type Finding,
  type PlanItem,
  type TreatmentPlan,
} from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { AnimalIdentity, VaccineCardDoc } from "./vaccine-card"
import { LabDoc, PrescriptionDoc, VisitDoc } from "./visit-print"
import { formatDate, formatDateTime, formatPhone, GENDER_LABELS } from "@/lib/format"
import type { AnimalInfo, Appointment, Branch, Clinic, Patient } from "@/lib/types"
import { cn } from "@/lib/utils"

type Doc = (typeof DOCS)[number]
const DOCS = ["plan", "history", "file", "vaccines", "visit", "prescription", "lab"] as const
const TITLES: Record<Doc, string> = {
  plan: "Tedavi Planı ve Fiyat Teklifi",
  history: "Yapılan Tedaviler",
  file: "Hasta Dosyası",
  vaccines: "Aşı Karnesi",
  visit: "Muayene Raporu",
  prescription: "Reçete",
  lab: "Tahlil Sonucu",
}
const EXPORT_KIND = {
  plan: "treatment_plan",
  history: "treatment_history",
  file: "patient_file",
  vaccines: "vaccine_card",
  visit: "visit_record",
  prescription: "prescription",
  lab: "lab_result",
} as const

const qs = (o: Record<string, string>) => `?${new URLSearchParams(o)}`

/** `/print/patients/:id?doc=plan&plan=…|history|file|vaccines|visit&record=…|prescription&record=…|lab&record=…` (K-022, K-046, K-051, K-052). */
export function PatientPrint() {
  const { id } = useParams<{ id: string }>()
  const search = useSearchParams()
  const doc = DOCS.find((d) => d === search.get("doc")) ?? "file"
  const planId = search.get("plan")
  const recordId = search.get("record")
  const me = useMe().data!

  const patient = useQuery({
    queryKey: ["patients", "detail", id],
    queryFn: () => api.get<Patient>(`/patients/${id}`),
  })
  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  // Vet clinics have no mouth chart (K-044).
  const dental = useVertical() === "dental"
  const findings = useQuery({
    queryKey: ["clinical", id, "findings"],
    queryFn: () => (dental ? api.get<Finding[]>(`/patients/${id}/findings`) : []),
  })
  const plans = useQuery({
    queryKey: ["clinical", id, "plans"],
    queryFn: () => api.get<TreatmentPlan[]>(`/patients/${id}/treatment-plans`),
  })
  const anamnesis = useAnamnesis(id, doc === "file")
  // Aşı karnesi (vet, K-046), muayene raporu ve reçete (K-051).
  const vaccines = doc === "vaccines"
  const animalDoc = vaccines || doc === "visit" || doc === "prescription" || doc === "lab"
  const animal = useQuery({
    queryKey: ["patients", "animal", id],
    queryFn: () => api.get<AnimalInfo>(`/patients/${id}/animal`),
    enabled: animalDoc,
  })
  const vaccinations = useQuery({
    queryKey: ["vaccinations", id],
    queryFn: () => api.get<Vaccination[]>(`/patients/${id}/vaccinations`),
    enabled: vaccines || doc === "visit",
  })
  const visits = useQuery({
    queryKey: ["visits", id],
    queryFn: () => api.get<ClinicalVisit[]>(`/patients/${id}/visits`),
    enabled: doc === "visit" || doc === "prescription",
  })
  const prescriptions = useQuery({
    queryKey: ["prescriptions", id],
    queryFn: () => api.get<Prescription[]>(`/patients/${id}/prescriptions`),
    enabled: doc === "visit" || doc === "prescription",
  })
  const labs = useQuery({
    queryKey: ["lab-results", id],
    queryFn: () => api.get<LabResult[]>(`/patients/${id}/lab-results`),
    enabled: doc === "lab",
  })
  const [range] = useState(() => {
    const now = new Date()
    return {
      from: `${addDays(now, -3300).toISOString().slice(0, 10)}T00:00:00Z`,
      to: `${addDays(now, 365).toISOString().slice(0, 10)}T00:00:00Z`,
    }
  })
  const appointments = useQuery({
    queryKey: ["appointments", "patient-print", id],
    queryFn: () => api.get<Appointment[]>(`/appointments${qs({ patientId: id, ...range })}`),
    enabled: doc === "file" && me.permissions.includes("appointments.read"),
  })

  const queries = [
    patient,
    clinic,
    plans,
    findings,
    ...(doc === "file" && dental ? [anamnesis] : []),
    ...(animalDoc ? [animal] : []),
    ...(vaccines || doc === "visit" ? [vaccinations] : []),
    ...(doc === "visit" || doc === "prescription" ? [visits, prescriptions] : []),
    ...(doc === "lab" ? [labs] : []),
  ]
  const error = queries.find((q) => q.isError)?.error
  const ready = queries.every((q) => q.isSuccess)
  const plan = plans.data?.find((p) => p.id === planId)
  const visit = doc === "visit" ? visits.data?.find((v) => v.id === recordId) : undefined
  const rx = doc === "prescription" ? prescriptions.data?.find((r) => r.id === recordId) : undefined
  const lab = doc === "lab" ? labs.data?.find((r) => r.id === recordId) : undefined

  // Audit once the document is on screen (KVKK: who exported which patient).
  const recorded = useRef(false)
  useEffect(() => {
    if (!ready || recorded.current) return
    recorded.current = true
    void api
      .post(`/patients/${id}/exports`, {
        kind: EXPORT_KIND[doc],
        ...(doc === "plan" && planId ? { planId } : {}),
        ...((doc === "visit" || doc === "prescription" || doc === "lab") && recordId
          ? { recordId }
          : {}),
      })
      .catch(() => {})
    const p = patient.data!
    document.title = `${TITLES[doc]} - ${p.firstName} ${p.lastName}`
  }, [ready, doc, id, planId, recordId, patient.data])

  if (error) return <p className="text-destructive">{errorMessage(error)}</p>
  if (!ready)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  if (doc === "plan" && !plan) return <p>Tedavi planı bulunamadı.</p>
  if (doc === "visit" && !visit) return <p>Muayene bulunamadı.</p>
  if (doc === "prescription" && !rx) return <p>Reçete bulunamadı.</p>
  if (doc === "lab" && !lab) return <p>Tahlil bulunamadı.</p>

  const p = patient.data!
  const branch = branches.data?.find((b) => b.isActive) ?? branches.data?.[0]

  return (
    <article className="grid gap-6">
      <header className="flex items-start justify-between gap-6 border-b pb-4">
        <div>
          <p className="text-lg font-semibold">{clinic.data!.name}</p>
          {branch ? (
            <p className="text-xs text-muted-foreground">
              {[branch.address, branch.phoneE164 ? formatPhone(branch.phoneE164) : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
        </div>
        <div className="text-right">
          <h1 className="text-base font-semibold">{TITLES[doc]}</h1>
          <p className="text-xs text-muted-foreground">{formatDate(new Date().toISOString())}</p>
        </div>
      </header>

      {animalDoc ? <AnimalIdentity patient={p} animal={animal.data!} /> : null}
      <dl className={cn("grid grid-cols-3 gap-4", animalDoc && "hidden")}>
        <Info label="Hasta">
          {p.firstName} {p.lastName}
        </Info>
        <Info label="Dosya no">{p.fileNo}</Info>
        <Info label="Doğum tarihi">{p.birthDate ? formatDate(p.birthDate) : null}</Info>
        {doc === "plan" ? (
          <>
            <Info label="Plan">{plan!.name}</Info>
            <Info label="Sorumlu hekim">{plan!.doctorName}</Info>
            <Info label="Durum">{PLAN_STATUS_LABELS[plan!.status]}</Info>
          </>
        ) : null}
      </dl>

      {doc === "plan" ? <PlanDoc plan={plan!} findings={findings.data!} /> : null}
      {doc === "history" ? <HistoryTable plans={plans.data!} /> : null}
      {vaccines ? <VaccineCardDoc vaccinations={vaccinations.data!} /> : null}
      {visit ? (
        <VisitDoc
          visit={visit}
          prescriptions={prescriptions.data!.filter((r) => r.visitId === visit.id)}
          vaccinations={vaccinations.data!.filter((s) => s.visitId === visit.id)}
        />
      ) : null}
      {rx ? <PrescriptionDoc rx={rx} weightKg={rxWeight(rx, visits.data!)} /> : null}
      {lab ? (
        <LabDoc
          result={lab}
          earlier={labs.data!.filter(
            (r) =>
              r.id !== lab.id &&
              r.takenOn <= lab.takenOn &&
              (lab.panelId ? r.panelId === lab.panelId : r.panelName === lab.panelName),
          )}
        />
      ) : null}
      {doc === "file" ? (
        <FileDoc
          patient={p}
          anamnesis={anamnesis.data ?? null}
          findings={findings.data!}
          plans={plans.data!}
          appointments={appointments.data}
        />
      ) : null}

      <footer className="border-t pt-3 text-[11px] text-muted-foreground">
        {formatDateTime(new Date().toISOString())} tarihinde {me.user.fullName} tarafından
        oluşturuldu. Bu belge kişisel sağlık verisi içerir; KVKK kapsamında korunmalıdır.
      </footer>
    </article>
  )
}

/** The prescription's visit weight, else the last one weighed by then. */
function rxWeight(rx: Prescription, visits: ClinicalVisit[]) {
  const own = visits.find((v) => v.id === rx.visitId)
  if (own?.weightKg != null) return own.weightKg
  return (
    visits.find((v) => v.weightKg != null && v.visitedAt.slice(0, 10) <= rx.issuedOn)?.weightKg ??
    null
  )
}

export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words whitespace-pre-line">{children || "—"}</dd>
    </div>
  )
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 break-inside-avoid-page">
      <h2 className="border-b pb-1 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

export function Table({
  head,
  rows,
  foot,
  align = [],
}: {
  head: string[]
  rows: React.ReactNode[][]
  foot?: React.ReactNode[][]
  /** Columns aligned right (amounts). */
  align?: number[]
}) {
  const cell = (i: number) => cn("px-2 py-1.5 align-top", align.includes(i) && "text-right")
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="border-b text-left text-[11px] text-muted-foreground">
          {head.map((h, i) => (
            <th key={h} className={cn(cell(i), "font-medium")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="border-b break-inside-avoid">
            {r.map((c, i) => (
              <td key={i} className={cn(cell(i), "tabular-nums")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {foot ? (
        <tfoot>
          {foot.map((r, ri) => (
            <tr key={ri} className="font-medium">
              {r.map((c, i) => (
                <td key={i} className={cn(cell(i), "tabular-nums")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tfoot>
      ) : null}
    </table>
  )
}

const isPrimary = (t: number | null) => t !== null && t >= 50

function Chart({ findings, items }: { findings: Finding[]; items: PlanItem[] }) {
  if (useVertical() === "vet") return null
  const primary = [...findings.map((f) => f.tooth), ...items.map((i) => i.tooth)].some(isPrimary)
  const props = {
    findings,
    items,
    layers: { findings: true, treatments: true },
    selection: new Map(),
  }
  return (
    // The screen chart is wider than A4; zoom keeps all 32 teeth on the page.
    <div className="grid gap-2 [zoom:0.8]">
      <Odontogram {...props} primary={false} />
      {primary ? <Odontogram {...props} primary /> : null}
    </div>
  )
}

const sum = (items: PlanItem[]) => items.reduce((s, i) => s + itemNet(i), 0)

function PlanDoc({ plan, findings }: { plan: TreatmentPlan; findings: Finding[] }) {
  // Vet offers (K-045): no mouth chart, no tooth column, the owner signs.
  const dental = useVertical() === "dental"
  const items = plan.items.filter((i) => i.status !== "cancelled")
  const done = items.filter((i) => i.status === "done")
  const total = sum(items)
  const discount = items.reduce((s, i) => s + i.discount, 0)
  const lead = dental ? ["", ""] : [""]
  return (
    <>
      {dental ? (
        <Section title="Diş şeması">
          <Chart findings={findings} items={items} />
        </Section>
      ) : null}
      <Section title={dental ? "Tedaviler" : "Hizmetler"}>
        <Table
          head={[
            ...(dental ? ["Diş / bölge"] : []),
            dental ? "Tedavi" : "Hizmet",
            "Durum",
            "Tutar",
          ]}
          align={[dental ? 3 : 2]}
          rows={items.map((i) => [
            ...(dental ? [itemLocation(i)] : []),
            i.name,
            ITEM_STATUS_LABELS[i.status],
            formatMoney(itemNet(i)),
          ])}
          foot={[
            ...(discount ? [[...lead, "İndirim", `−${formatMoney(discount)}`]] : []),
            [...lead, "Toplam", formatMoney(total)],
            ...(done.length
              ? [
                  [...lead, "Yapılan", formatMoney(sum(done))],
                  [...lead, "Kalan", formatMoney(total - sum(done))],
                ]
              : []),
          ]}
        />
        {plan.notes ? <p className="whitespace-pre-line">{plan.notes}</p> : null}
      </Section>
      <section className="grid gap-8 break-inside-avoid">
        <p className="text-xs text-muted-foreground">
          {dental
            ? "Yukarıdaki tedavi planı, tedavinin seçenekleri, olası riskleri ve ücretleri hakkında bilgilendirildim. Planı okudum ve kabul ediyorum."
            : "Yukarıdaki hizmetler, olası riskleri ve ücretleri hakkında bilgilendirildim. Teklifi okudum ve kabul ediyorum."}
        </p>
        <div className="grid grid-cols-2 gap-10">
          {(dental
            ? ["Hasta / veli adı, imza", "Hekim, kaşe, imza"]
            : ["Hayvan sahibi adı, imza", "Veteriner hekim, kaşe, imza"]
          ).map((l) => (
            <div key={l} className="grid gap-12">
              <span className="text-xs text-muted-foreground">{l}</span>
              <span className="border-b" />
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

function HistoryTable({ plans }: { plans: TreatmentPlan[] }) {
  const done = plans
    .flatMap((p) => p.items)
    .filter((i) => i.status === "done" && i.doneAt)
    .sort((a, b) => Date.parse(a.doneAt!) - Date.parse(b.doneAt!))
  if (!done.length) return <p className="text-muted-foreground">Yapılmış tedavi kaydı yok.</p>
  return (
    <Table
      head={["Tarih", "Diş / bölge", "Tedavi", "Hekim", "Tutar"]}
      align={[4]}
      rows={done.map((i) => [
        formatDate(i.doneAt),
        itemLocation(i),
        i.name,
        i.doneByName ?? "—",
        formatMoney(itemNet(i)),
      ])}
      foot={[["", "", "", "Toplam", formatMoney(sum(done))]]}
    />
  )
}

function FileDoc({
  patient: p,
  anamnesis,
  findings,
  plans,
  appointments,
}: {
  patient: Patient
  anamnesis: ReturnType<typeof useAnamnesis>["data"] | null
  findings: Finding[]
  plans: TreatmentPlan[]
  appointments: Appointment[] | undefined
}) {
  const active = plans.filter((pl) => pl.status !== "rejected")
  const chartItems = active.flatMap((pl) => pl.items).filter((i) => i.status !== "cancelled")
  return (
    <>
      <Section title="Kimlik ve iletişim">
        <dl className="grid grid-cols-3 gap-4">
          <Info label="Telefon">{p.phoneE164 ? formatPhone(p.phoneE164) : null}</Info>
          <Info label="E-posta">{p.email}</Info>
          <Info label="Cinsiyet">{p.gender ? GENDER_LABELS[p.gender] : null}</Info>
          <Info label="TC kimlik no">{p.hasNationalId ? "Kayıtlı (şifreli)" : null}</Info>
          <Info label="Kayıt tarihi">{formatDate(p.createdAt)}</Info>
          <Info label="KVKK açık rıza">
            {p.kvkkConsentAt ? formatDate(p.kvkkConsentAt) : "Yok"}
          </Info>
          <div className="col-span-3">
            <Info label="Adres">{p.address}</Info>
          </div>
          {p.notes ? (
            <div className="col-span-3">
              <Info label="Not">{p.notes}</Info>
            </div>
          ) : null}
        </dl>
      </Section>

      <Section title="Anamnez">
        {anamnesis ? (
          <>
            <p className="text-[11px] text-muted-foreground">
              {formatDateTime(anamnesis.createdAt)}
              {anamnesis.recordedByName ? ` · ${anamnesis.recordedByName}` : ""}
            </p>
            <AnamnesisSummary data={anamnesis.data} />
          </>
        ) : (
          <p className="text-muted-foreground">Anamnez alınmadı.</p>
        )}
      </Section>

      <Section title="Diş şeması ve bulgular">
        <Chart findings={findings} items={chartItems} />
        {findings.length ? (
          <Table
            head={["Diş", "Bulgu", "Yüzey", "Not"]}
            rows={findings.map((f) => [
              f.tooth,
              FINDING_LABELS[f.kind],
              surfacesText(f.surfaces) || "—",
              f.notes ?? "",
            ])}
          />
        ) : null}
      </Section>

      <Section title="Tedavi planları">
        {plans.length ? (
          plans.map((pl) => (
            <div key={pl.id} className="grid gap-1 break-inside-avoid">
              <p className="font-medium">
                {pl.name}{" "}
                <span className="font-normal text-muted-foreground">
                  · {PLAN_STATUS_LABELS[pl.status]}
                  {pl.doctorName ? ` · ${pl.doctorName}` : ""} · {formatDate(pl.createdAt)}
                </span>
              </p>
              <Table
                head={["Diş / bölge", "Tedavi", "Durum", "Tutar"]}
                align={[3]}
                rows={pl.items.map((i) => [
                  itemLocation(i),
                  i.name,
                  i.status === "done" && i.doneAt
                    ? `Yapıldı ${formatDate(i.doneAt)}`
                    : ITEM_STATUS_LABELS[i.status],
                  formatMoney(itemNet(i)),
                ])}
              />
            </div>
          ))
        ) : (
          <p className="text-muted-foreground">Tedavi planı yok.</p>
        )}
      </Section>

      <Section title="Yapılan tedaviler">
        <HistoryTable plans={plans} />
      </Section>

      {appointments ? (
        <Section title="Randevular">
          {appointments.length ? (
            <Table
              head={["Tarih", "Hekim", "İşlem", "Durum"]}
              rows={[...appointments]
                .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
                .map((a) => [
                  formatDateTime(a.startsAt),
                  a.doctorName ?? "—",
                  a.title ?? "—",
                  STATUS_LABELS[a.status],
                ])}
            />
          ) : (
            <p className="text-muted-foreground">Randevu yok.</p>
          )}
        </Section>
      ) : null}
    </>
  )
}
