"use client"

import type {
  ReportAppointments,
  ReportDoctor,
  ReportKind,
  ReportOverview,
  ReportPatients,
  ReportTreatments,
} from "@clinic/contracts"
import { Download, Sparkles } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { PeriodPicker, usePeriod } from "@/components/finance/period-picker"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { openAssistant, useAssistantStatus } from "@/lib/assistant"
import { csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { GENDER_LABELS, ROLE_LABELS, SOURCE_LABELS } from "@/lib/format"
import { bucketLabel, REPORT_QUESTIONS, REPORT_TABS, useReport, WEEKDAYS } from "@/lib/reports"
import { AppointmentsTab } from "./appointments-tab"
import { DoctorsTab, MyPerformance } from "./doctors-tab"
import { OverviewTab } from "./overview-tab"
import { PatientsTab } from "./patients-tab"
import { TreatmentsTab } from "./treatments-tab"

/** "Rapora sor": the question goes straight to the assistant (K-030). */
function AskBox() {
  const [text, setText] = useState("")
  const ask = (q: string) => {
    if (!q.trim()) return
    openAssistant(q, true)
    setText("")
  }
  return (
    <Card className="py-3">
      <CardContent className="grid gap-2 px-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            ask(text)
          }}
        >
          <div className="relative flex-1">
            <Sparkles className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-primary" />
            <Input
              className="pl-8"
              value={text}
              maxLength={500}
              onChange={(e) => setText(e.target.value)}
              placeholder="Raporlara soru sorun: “Geçen ay en çok kazandıran tedavi?”"
              aria-label="Raporlara soru sorun"
            />
          </div>
          <Button type="submit" disabled={!text.trim()}>
            Sor
          </Button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {REPORT_QUESTIONS.map((q) => (
            <Button
              key={q}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-full text-xs"
              onClick={() => ask(q)}
            >
              {q}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

type Csv = { head: string[]; rows: (string | number | null)[][] }

/** The open tab as a spreadsheet. */
function csvFor(
  tab: ReportKind,
  d: {
    overview?: ReportOverview
    doctors?: ReportDoctor[]
    treatments?: ReportTreatments
    appointments?: ReportAppointments
    patients?: ReportPatients
  },
): Csv | null {
  switch (tab) {
    case "overview":
      return d.overview
        ? {
            head: ["Dönem", "Ciro", "Tahsilat", "Gider", "Yeni hasta", "Randevu"],
            rows: d.overview.series.map((s) => [
              bucketLabel(s.key),
              csvMoney(s.charged),
              csvMoney(s.collected),
              csvMoney(s.expenses),
              s.newPatients,
              s.appointments,
            ]),
          }
        : null
    case "doctors":
      return d.doctors
        ? {
            head: [
              "Hekim",
              "Rol",
              "Tedavi",
              "Ciro",
              "Hasta",
              "Randevu",
              "Gelmedi",
              "Teklif",
              "Kabul",
              "Kabul tutarı",
              "Plana bağlı tahsilat",
            ],
            rows: d.doctors.map((r) => [
              r.fullName,
              ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role,
              r.doneCount,
              csvMoney(r.charged),
              r.treatedPatients,
              r.appointments,
              r.noShow,
              r.proposedCount,
              r.acceptedCount,
              csvMoney(r.acceptedValue),
              csvMoney(r.collectedOnPlans),
            ]),
          }
        : null
    case "treatments":
      return d.treatments
        ? {
            head: ["Tedavi", "Kategori", "Adet", "İndirim", "Ciro"],
            rows: d.treatments.top.map((t) => [
              t.name,
              t.category,
              t.count,
              csvMoney(t.discount),
              csvMoney(t.charged),
            ]),
          }
        : null
    case "appointments":
      return d.appointments
        ? {
            head: ["Gün", "Saat", "Randevu"],
            rows: d.appointments.heatmap.map((h) => [
              WEEKDAYS[h.weekday - 1] ?? h.weekday,
              `${String(h.hour).padStart(2, "0")}:00`,
              h.count,
            ]),
          }
        : null
    case "patients":
      return d.patients
        ? {
            head: ["Grup", "Değer", "Yeni hasta"],
            rows: [
              ...d.patients.bySource.map((s) => [
                "Kaynak",
                s.source ? (SOURCE_LABELS[s.source] ?? s.source) : "Belirtilmemiş",
                s.count,
              ]),
              ...d.patients.byAge.map((a) => ["Yaş", a.group ?? "Doğum tarihi yok", a.count]),
              ...d.patients.byGender.map((g) => [
                "Cinsiyet",
                g.gender
                  ? (GENDER_LABELS[g.gender as keyof typeof GENDER_LABELS] ?? g.gender)
                  : "Belirtilmemiş",
                g.count,
              ]),
            ],
          }
        : null
  }
}

/** Raporlar (K-030): one page, a tab per question, the period shared by every tab. */
export function Reports() {
  const canView = useCan("reports.view")
  const canOwn = useCan("reports.own")
  const aiOn = useAssistantStatus().data?.enabled ?? false
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const tab =
    (Object.keys(REPORT_TABS) as ReportKind[]).find((t) => t === search.get("tab")) ?? "overview"
  const p = usePeriod("this_month")

  const overview = useReport<ReportOverview>("overview", p.range, canView && tab === "overview")
  const doctors = useReport<ReportDoctor[]>("doctors", p.range, canView && tab === "doctors")
  const treatments = useReport<ReportTreatments>(
    "treatments",
    p.range,
    canView && tab === "treatments",
  )
  const appointments = useReport<ReportAppointments>(
    "appointments",
    p.range,
    canView && tab === "appointments",
  )
  const patients = useReport<ReportPatients>("patients", p.range, canView && tab === "patients")
  const mine = useReport<ReportDoctor | null>("me", p.range, !canView && canOwn)

  if (!canView && canOwn)
    return (
      <>
        <PageHeader
          title="Raporlar"
          description="Seçilen dönemde sizin tedavi ve randevularınız."
        />
        <PeriodPicker {...p} />
        <MyPerformance data={mine.data} />
      </>
    )
  if (!canView)
    return <PageHeader title="Raporlar" description="Bu sayfa için rapor yetkisi gerekir." />

  const csv = csvFor(tab, {
    overview: overview.data,
    doctors: doctors.data,
    treatments: treatments.data,
    appointments: appointments.data,
    patients: patients.data,
  })

  return (
    <>
      <PageHeader
        title="Raporlar"
        description="Ciro, hekim performansı, tedaviler, randevu yoğunluğu ve hasta kaynakları."
      />
      {aiOn ? <AskBox /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker {...p} />
        <Button
          variant="outline"
          className="ml-auto"
          disabled={!csv?.rows.length}
          onClick={() =>
            csv &&
            exportCsv("reports", `rapor-${tab}`, csv.head, csv.rows).catch((e) =>
              toast.error(errorMessage(e)),
            )
          }
        >
          <Download /> Excel&apos;e aktar
        </Button>
      </div>
      <Tabs
        value={tab}
        onValueChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
      >
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            {(Object.keys(REPORT_TABS) as ReportKind[]).map((t) => (
              <TabsTrigger key={t} value={t}>
                {REPORT_TABS[t]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="overview" className="mt-4">
          <OverviewTab data={overview.data} />
        </TabsContent>
        <TabsContent value="doctors" className="mt-4">
          <DoctorsTab data={doctors.data} />
        </TabsContent>
        <TabsContent value="treatments" className="mt-4">
          <TreatmentsTab data={treatments.data} />
        </TabsContent>
        <TabsContent value="appointments" className="mt-4">
          <AppointmentsTab data={appointments.data} />
        </TabsContent>
        <TabsContent value="patients" className="mt-4">
          <PatientsTab data={patients.data} />
        </TabsContent>
      </Tabs>
    </>
  )
}
