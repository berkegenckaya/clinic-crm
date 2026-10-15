"use client"

import { useState } from "react"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { dateInput, PERIOD_LABELS, periodRange, type Period } from "@/lib/finance"

export function usePeriod(initial: Period = "this_month") {
  const [period, setPeriod] = useState<Period>(initial)
  const [custom, setCustom] = useState(() => {
    const today = dateInput(new Date())
    return { from: `${today.slice(0, 8)}01`, to: today }
  })
  return { period, setPeriod, custom, setCustom, range: periodRange(period, custom) }
}

export function PeriodPicker({
  period,
  setPeriod,
  custom,
  setCustom,
  options = Object.keys(PERIOD_LABELS) as Period[],
}: Omit<ReturnType<typeof usePeriod>, "range"> & { options?: Period[] }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
        <SelectTrigger className="w-40" aria-label="Dönem">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((p) => (
            <SelectItem key={p} value={p}>
              {PERIOD_LABELS[p]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {period === "custom" ? (
        <div className="flex items-center gap-1">
          <Input
            type="date"
            className="w-38"
            aria-label="Başlangıç"
            value={custom.from}
            max={custom.to}
            onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))}
          />
          <span className="text-muted-foreground">–</span>
          <Input
            type="date"
            className="w-38"
            aria-label="Bitiş"
            value={custom.to}
            min={custom.from}
            onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))}
          />
        </div>
      ) : null}
    </div>
  )
}
