import { z } from "zod"
import { DEFAULT_TREATMENT_CATALOG, type TreatmentEffect, type TreatmentScope } from "./clinical.js"

// --- verticals (K-044) -------------------------------------------------------
/** Kind of practice: picks the clinical modules, terms and brand. Fixed at signup. */
export const CLINIC_VERTICALS = ["dental", "vet"] as const
export type ClinicVertical = (typeof CLINIC_VERTICALS)[number]
export const clinicVerticalSchema = z.enum(CLINIC_VERTICALS)

type CatalogSeed = ReadonlyArray<{
  category: string
  name: string
  scope: TreatmentScope
  effect: TreatmentEffect | null
}>

/**
 * Common Turkish veterinary services, copied into each new vet clinic. No
 * prices, like the dental list: the clinic fills its own.
 */
export const DEFAULT_VET_CATALOG: CatalogSeed = (
  [
    ["Muayene", "Muayene"],
    ["Muayene", "Kontrol muayenesi"],
    ["Muayene", "Acil muayene"],
    ["Aşı", "Karma aşı (köpek)"],
    ["Aşı", "Karma aşı (kedi)"],
    ["Aşı", "Kuduz aşısı"],
    ["Aşı", "Bronşin (kennel cough) aşısı"],
    ["Aşı", "Lösemi (FeLV) aşısı"],
    ["Parazit", "İç parazit uygulaması"],
    ["Parazit", "Dış parazit uygulaması"],
    ["Laboratuvar", "Hemogram"],
    ["Laboratuvar", "Biyokimya paneli"],
    ["Laboratuvar", "Hızlı test"],
    ["Laboratuvar", "İdrar tahlili"],
    ["Laboratuvar", "Dışkı muayenesi"],
    ["Görüntüleme", "Röntgen"],
    ["Görüntüleme", "Ultrasonografi"],
    ["Cerrahi", "Kısırlaştırma (dişi kedi)"],
    ["Cerrahi", "Kısırlaştırma (erkek kedi)"],
    ["Cerrahi", "Kısırlaştırma (dişi köpek)"],
    ["Cerrahi", "Kısırlaştırma (erkek köpek)"],
    ["Cerrahi", "Yara dikişi"],
    ["Cerrahi", "Kitle / tümör operasyonu"],
    ["Diş", "Diş taşı temizliği"],
    ["Diş", "Diş çekimi"],
    ["Uygulama", "Mikroçip uygulaması"],
    ["Uygulama", "Pet pasaportu"],
    ["Uygulama", "Serum (sıvı) tedavisi"],
    ["Uygulama", "Enjeksiyon"],
    ["Bakım", "Tırnak kesimi"],
    ["Bakım", "Kulak temizliği"],
    ["Yatış", "Yatış (günlük)"],
  ] satisfies [string, string][]
).map(([category, name]) => ({ category, name, scope: "general", effect: null }))

export const defaultCatalogFor = (vertical: ClinicVertical): CatalogSeed =>
  vertical === "vet" ? DEFAULT_VET_CATALOG : DEFAULT_TREATMENT_CATALOG
