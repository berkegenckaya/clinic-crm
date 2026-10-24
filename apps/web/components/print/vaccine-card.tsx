"use client"

import type { Vaccination } from "@clinic/contracts"
import { formatDate, formatPhone } from "@/lib/format"
import type { AnimalInfo, Patient } from "@/lib/types"
import { ANIMAL_GENDER_LABELS, doseText, ownerName, speciesLine } from "@/lib/vet"
import { Info, Section, Table } from "./patient-print"

/** Identity block of the vaccine card: the animal and its owner. */
export function AnimalIdentity({ patient: p, animal }: { patient: Patient; animal: AnimalInfo }) {
  const { profile, owner } = animal
  const sex = p.gender === "female" || p.gender === "male" ? ANIMAL_GENDER_LABELS[p.gender] : null
  return (
    <dl className="grid grid-cols-3 gap-4">
      <Info label="Hayvan">{p.firstName}</Info>
      <Info label="Tür ve ırk">{profile ? speciesLine(profile) : null}</Info>
      <Info label="Cinsiyet">
        {[sex, profile?.neutered ? "kısırlaştırılmış" : null].filter(Boolean).join(", ")}
      </Info>
      <Info label="Doğum tarihi">{p.birthDate ? formatDate(p.birthDate) : null}</Info>
      <Info label="Renk">{profile?.color}</Info>
      <Info label="Mikroçip no">{profile?.microchipNo}</Info>
      <Info label="Sahibi">{owner ? ownerName(owner) : null}</Info>
      <Info label="Telefon">{owner?.phoneE164 ? formatPhone(owner.phoneE164) : null}</Info>
      <Info label="Dosya no">{p.fileNo}</Info>
    </dl>
  )
}

/**
 * Aşı karnesi (K-046): vaccines and antiparasitics, oldest first, with room
 * for the vet's stamp. Medications and procedures stay off the card (K-050).
 */
export function VaccineCardDoc({ vaccinations }: { vaccinations: Vaccination[] }) {
  const rows = vaccinations
    .filter((v) => v.kind !== "medication" && v.kind !== "procedure")
    .sort((a, b) => a.givenOn.localeCompare(b.givenOn) || a.createdAt.localeCompare(b.createdAt))
  const next = rows
    .filter((v) => v.nextDueOn && !v.superseded)
    .sort((a, b) => a.nextDueOn!.localeCompare(b.nextDueOn!))
  return (
    <>
      <Section title="Yapılan aşılar ve uygulamalar">
        {rows.length ? (
          <Table
            head={[
              "Tarih",
              "Aşı / uygulama",
              "Doz",
              "Lot / üretici",
              "Sonraki doz",
              "Veteriner hekim",
            ]}
            rows={rows.map((v) => [
              formatDate(v.givenOn),
              v.name,
              doseText(v) ?? "—",
              [v.lotNo, v.manufacturer].filter(Boolean).join(" · ") || "—",
              v.nextDueOn ? formatDate(v.nextDueOn) : "—",
              v.doctorName ?? "—",
            ])}
          />
        ) : (
          <p className="text-muted-foreground">Aşı kaydı yok.</p>
        )}
      </Section>
      {next.length ? (
        <Section title="Sıradaki dozlar">
          <ul className="grid gap-1">
            {next.map((v) => (
              <li key={v.id} className="flex justify-between gap-4 border-b py-1">
                <span>{v.name}</span>
                <span className="font-medium tabular-nums">{formatDate(v.nextDueOn)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <div className="mt-6 grid grid-cols-2 gap-8 break-inside-avoid">
        <div />
        <div className="grid h-24 content-end border-t pt-1 text-center text-[11px] text-muted-foreground">
          Veteriner hekim kaşe / imza
        </div>
      </div>
    </>
  )
}
