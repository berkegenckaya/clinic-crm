"use client"

import { History } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatMoney, itemLocation, itemNet, type TreatmentPlan } from "@/lib/clinical"
import { formatDate } from "@/lib/format"

/**
 * Performed treatments, newest first, grouped by day: "on this date we did
 * this on that tooth". With teeth selected on the chart it narrows to them.
 */
export function TreatmentHistory({ plans, teeth }: { plans: TreatmentPlan[]; teeth: number[] }) {
  const filter = new Set(teeth)
  const done = plans
    .flatMap((p) => p.items.map((i) => ({ ...i, planName: p.name })))
    .filter((i) => i.status === "done" && i.doneAt)
    .filter((i) => !filter.size || (i.tooth !== null && filter.has(i.tooth)))
    .sort((a, b) => Date.parse(b.doneAt!) - Date.parse(a.doneAt!))

  const days = new Map<string, typeof done>()
  for (const i of done) {
    const day = i.doneAt!.slice(0, 10)
    days.set(day, [...(days.get(day) ?? []), i])
  }

  return (
    <Card className="content-start">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4 text-primary" /> Tedavi geçmişi
        </CardTitle>
        <CardDescription>
          {filter.size
            ? `Yalnız seçili dişler: ${[...filter].sort((a, b) => a - b).join(", ")}`
            : "Yapılan tedaviler, en yeni üstte."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {days.size ? (
          <ol className="relative grid gap-4 border-l pl-4">
            {[...days].map(([day, items]) => (
              <li key={day} className="grid gap-1.5">
                <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-chart-2" />
                <span className="text-xs font-medium text-muted-foreground">
                  {formatDate(items[0]!.doneAt)}
                </span>
                <ul className="grid gap-1.5">
                  {items.map((i) => (
                    <li key={i.id} className="text-sm">
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-12 font-medium tabular-nums">{itemLocation(i)}</span>
                        <span className="flex-1">{i.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatMoney(itemNet(i))}
                        </span>
                      </div>
                      <div className="pl-14 text-xs text-muted-foreground">
                        {[i.doneByName, i.planName].filter(Boolean).join(" · ")}
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">
            {filter.size ? "Seçili dişlerde yapılmış tedavi yok." : "Henüz yapılmış tedavi yok."}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
