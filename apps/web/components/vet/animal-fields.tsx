"use client"

import { Plus, X } from "lucide-react"
import { useState } from "react"
import { Controller, useWatch, type UseFormReturn } from "react-hook-form"
import type { z } from "zod"
import { SPECIES, type animalSchema } from "@clinic/contracts"
import { emptyToUndefined, MoreFields, TextField } from "@/components/form-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ANIMAL_GENDER_LABELS, SPECIES_LABELS } from "@/lib/vet"

export type AnimalIn = z.input<typeof animalSchema>
export type AnimalValues = z.output<typeof animalSchema>

const NONE = "__none"

/** Suggestions only; any breed can be typed. */
const BREEDS: Partial<Record<AnimalIn["species"], string[]>> = {
  cat: [
    "Tekir",
    "Melez",
    "British Shorthair",
    "Scottish Fold",
    "İran (Persian)",
    "Van kedisi",
    "Ankara kedisi",
    "Siyam",
    "Maine Coon",
    "Sfenks",
  ],
  dog: [
    "Melez",
    "Golden Retriever",
    "Labrador Retriever",
    "Kangal",
    "Alman Kurdu",
    "Pomeranian",
    "Maltese Terrier",
    "Poodle",
    "Yorkshire Terrier",
    "French Bulldog",
    "Beagle",
    "Husky",
    "Chihuahua",
    "Cavalier King Charles",
  ],
}

const ALERT_SUGGESTIONS = ["Isırır", "Tırmalar", "Agresif", "Alerji", "Kronik hastalık"]

/** Birth date from an age in years (owners often know only that). */
function birthDateForAge(years: number) {
  const d = new Date()
  d.setFullYear(d.getFullYear() - years)
  return d.toISOString().slice(0, 10)
}

function AlertsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState("")
  const add = (raw: string) => {
    const t = raw.trim().slice(0, 40)
    if (t && !value.includes(t) && value.length < 10) onChange([...value, t])
    setText("")
  }
  return (
    <div className="grid gap-2">
      {value.length ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((a) => (
            <Badge key={a} variant="outline" className="gap-1 border-chart-3/50 text-chart-3">
              {a}
              <button
                type="button"
                aria-label={`${a} uyarısını kaldır`}
                onClick={() => onChange(value.filter((x) => x !== a))}
                className="rounded-full hover:bg-chart-3/15"
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Input
          id="f-alerts"
          value={text}
          placeholder="Ör. Penisilin alerjisi"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              add(text)
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Ekle"
          onClick={() => add(text)}
        >
          <Plus />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {ALERT_SUGGESTIONS.filter((s) => !value.includes(s)).map((s) => (
          <Button
            key={s}
            type="button"
            variant="secondary"
            size="sm"
            className="h-6 rounded-full px-2.5 text-xs"
            onClick={() => add(s)}
          >
            + {s}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** Animal fields of the new-animal dialog and the edit sheet (K-045). */
export function AnimalFields({
  form,
  compact,
}: {
  form: UseFormReturn<AnimalIn, unknown, AnimalValues>
  /** New animal: name and species only, the rest behind "Diğer bilgiler" (K-053). */
  compact?: boolean
}) {
  const { register, control, formState, setValue } = form
  const { errors } = formState
  const species = useWatch({ control, name: "species" })
  const [age, setAge] = useState("")

  const essentials = (
    <>
      <TextField
        label="Adı"
        registration={register("name")}
        error={errors.name}
        autoComplete="off"
      />
      <Controller
        control={control}
        name="species"
        render={({ field }) => (
          <Field data-invalid={!!errors.species}>
            <FieldLabel htmlFor="f-species">Tür</FieldLabel>
            <Select value={field.value ?? ""} onValueChange={field.onChange}>
              <SelectTrigger id="f-species" className="w-full" aria-invalid={!!errors.species}>
                <SelectValue placeholder="Seçin" />
              </SelectTrigger>
              <SelectContent>
                {SPECIES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {SPECIES_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError errors={[errors.species && { message: "Tür seçin" }]} />
          </Field>
        )}
      />
    </>
  )
  const rest = (
    <>
      <TextField
        label="Irk"
        registration={register("breed", emptyToUndefined)}
        error={errors.breed}
        list="breed-suggestions"
        autoComplete="off"
      />
      <datalist id="breed-suggestions">
        {(BREEDS[species] ?? []).map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      <TextField
        label="Renk"
        registration={register("color", emptyToUndefined)}
        error={errors.color}
        autoComplete="off"
      />
      <Controller
        control={control}
        name="gender"
        render={({ field }) => (
          <Field>
            <FieldLabel htmlFor="f-gender">Cinsiyet</FieldLabel>
            <Select
              value={field.value ?? NONE}
              onValueChange={(v) => field.onChange(v === NONE ? undefined : v)}
            >
              <SelectTrigger id="f-gender" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Belirtilmedi</SelectItem>
                {Object.entries(ANIMAL_GENDER_LABELS).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      />
      <Controller
        control={control}
        name="neutered"
        render={({ field }) => (
          <Field orientation="horizontal" className="self-end pb-2">
            <Checkbox
              id="f-neutered"
              checked={!!field.value}
              onCheckedChange={(v) => field.onChange(v === true)}
            />
            <FieldLabel htmlFor="f-neutered" className="font-normal">
              Kısırlaştırıldı
            </FieldLabel>
          </Field>
        )}
      />
      <Field data-invalid={!!errors.birthDate}>
        <FieldLabel htmlFor="f-birthDate">Doğum tarihi</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="f-birthDate"
            type="date"
            className="min-w-0 flex-1"
            {...register("birthDate", {
              ...emptyToUndefined,
              onChange: () => setAge(""),
            })}
          />
          <Input
            aria-label="Yaş"
            inputMode="numeric"
            placeholder="Yaş"
            className="w-20"
            value={age}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, 2)
              setAge(v)
              if (v)
                setValue("birthDate", birthDateForAge(Number(v)), {
                  shouldDirty: true,
                  shouldValidate: true,
                })
            }}
          />
        </div>
        <FieldDescription>Tarih bilinmiyorsa yaşı yazın.</FieldDescription>
        <FieldError errors={[errors.birthDate]} />
      </Field>
      <TextField
        label="Mikroçip no"
        registration={register("microchipNo", emptyToUndefined)}
        error={errors.microchipNo}
        inputMode="numeric"
        autoComplete="off"
        maxLength={20}
      />
      <Controller
        control={control}
        name="alerts"
        render={({ field }) => (
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="f-alerts">Uyarılar</FieldLabel>
            <AlertsInput value={field.value ?? []} onChange={field.onChange} />
            <FieldDescription>
              Kartın başında görünür: ısırır, alerji, kronik hastalık…
            </FieldDescription>
          </Field>
        )}
      />
      <Field data-invalid={!!errors.notes} className="sm:col-span-2">
        <FieldLabel htmlFor="f-notes">Notlar</FieldLabel>
        <Textarea id="f-notes" rows={2} {...register("notes", emptyToUndefined)} />
        <FieldError errors={[errors.notes]} />
      </Field>
    </>
  )

  if (!compact)
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {essentials}
        {rest}
      </div>
    )
  const restInvalid = (["breed", "color", "birthDate", "microchipNo", "notes"] as const).some(
    (k) => errors[k],
  )
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">{essentials}</div>
      <MoreFields hint="ırk, cinsiyet, yaş, mikroçip, uyarılar…" invalid={restInvalid}>
        <div className="grid gap-4 sm:grid-cols-2">{rest}</div>
      </MoreFields>
    </div>
  )
}
