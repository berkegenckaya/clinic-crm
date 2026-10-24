"use client"

import {
  labCode,
  labFlag,
  type ClinicalVisit,
  type LabResult,
  type LabValue,
  type Prescription,
  type Vaccination,
} from "@clinic/contracts"
import { formatDate, formatDateTime } from "@/lib/format"
import { labValueText, refText } from "@/lib/labs"
import { prescriptionLineText, vitalsText } from "@/lib/vet"
import { Info, Section, Table } from "./patient-print"

function Signature() {
  return (
    <div className="ml-auto grid w-56 gap-12 break-inside-avoid">
      <span className="text-xs text-muted-foreground">Veteriner hekim, kaşe, imza</span>
      <span className="border-b" />
    </div>
  )
}

function Lines({ rx }: { rx: Prescription }) {
  return (
    <Table
      head={["", "İlaç", "Doz · sıklık · süre", "Kullanım"]}
      rows={rx.items.map((l, i) => [
        `${i + 1}.`,
        l.name,
        prescriptionLineText(l) || "—",
        l.instructions ?? "",
      ])}
    />
  )
}

/** Muayene raporu (V3a, K-051): SOAP, vitals, prescriptions and applications of one visit. */
export function VisitDoc({
  visit: v,
  prescriptions,
  vaccinations,
}: {
  visit: ClinicalVisit
  prescriptions: Prescription[]
  vaccinations: Vaccination[]
}) {
  const soap = [
    ["Şikayet / anamnez", v.complaint],
    ["Muayene bulguları", v.findings],
    ["Tanı", v.diagnosis],
    ["Tedavi planı / not", v.plan],
  ] as const
  return (
    <>
      <Section title="Muayene">
        <dl className="grid grid-cols-3 gap-4">
          <Info label="Tarih">{formatDateTime(v.visitedAt)}</Info>
          <Info label="Hekim">{v.doctorName}</Info>
          <Info label="Vitaller">{vitalsText(v)}</Info>
          {soap.map(([label, text]) => (
            <div key={label} className="col-span-3">
              <Info label={label}>{text}</Info>
            </div>
          ))}
        </dl>
      </Section>
      {prescriptions.map((rx) => (
        <Section key={rx.id} title={`Reçete · ${formatDate(rx.issuedOn)}`}>
          <Lines rx={rx} />
          {rx.notes ? <p className="whitespace-pre-line">{rx.notes}</p> : null}
        </Section>
      ))}
      {vaccinations.length ? (
        <Section title="Yapılan uygulamalar">
          <Table
            head={["Uygulama", "Ürün", "Lot"]}
            rows={vaccinations.map((s) => [s.name, s.inventoryItemName ?? "—", s.lotNo ?? "—"])}
          />
        </Section>
      ) : null}
      <Signature />
    </>
  )
}

/** Reçete (V3a, K-051), on an A5 page. */
export function PrescriptionDoc({ rx, weightKg }: { rx: Prescription; weightKg: number | null }) {
  return (
    <>
      <style>{"@page { size: A5; margin: 10mm; }"}</style>
      <dl className="grid grid-cols-3 gap-4">
        <Info label="Tarih">{formatDate(rx.issuedOn)}</Info>
        <Info label="Hekim">{rx.doctorName}</Info>
        <Info label="Kilo">
          {weightKg != null ? `${weightKg.toLocaleString("tr-TR")} kg` : null}
        </Info>
      </dl>
      <Section title="Rp/">
        <Lines rx={rx} />
        {rx.notes ? <p className="whitespace-pre-line">{rx.notes}</p> : null}
      </Section>
      <Signature />
    </>
  )
}

const flagged = (v: LabValue | undefined) => {
  if (!v) return "—"
  const flag = labFlag(v)
  return flag ? (
    <strong>
      {labValueText(v)} {flag === "high" ? "▲" : "▼"}
    </strong>
  ) : (
    labValueText(v)
  )
}

/**
 * Tahlil sonucu (V3b, K-052): the values with their ranges, and the two
 * earlier results of the same panel for comparison.
 */
export function LabDoc({ result: r, earlier }: { result: LabResult; earlier: LabResult[] }) {
  const prev = earlier.slice(0, 2)
  const byCode = (res: LabResult, code: string) =>
    res.values.find((v) => labCode(v.code) === labCode(code))
  return (
    <>
      <Section title={r.panelName}>
        <dl className="grid grid-cols-3 gap-4">
          <Info label="Tarih">{formatDate(r.takenOn)}</Info>
          <Info label="Laboratuvar">{r.lab ?? "Klinik içi"}</Info>
          <Info label="Hekim">{r.doctorName}</Info>
        </dl>
        <Table
          head={[
            "Parametre",
            "Sonuç",
            "Birim",
            "Referans",
            ...prev.map((p) => `Önceki · ${formatDate(p.takenOn)}`),
          ]}
          rows={r.values.map((v) => [
            v.name,
            flagged(v),
            v.unit ?? "",
            refText(v) || "—",
            ...prev.map((p) => flagged(byCode(p, v.code))),
          ])}
        />
        <p className="text-[11px] text-muted-foreground">▲ referansın üstünde · ▼ altında</p>
        {r.notes ? <p className="whitespace-pre-line">{r.notes}</p> : null}
      </Section>
      <Signature />
    </>
  )
}
