"use client"

import { useQuery } from "@tanstack/react-query"
import type { DueVaccinations } from "@clinic/contracts"
import { ArrowRight, Syringe } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { api } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import { dueText } from "@/lib/vet"
import { SpeciesIcon } from "./species-icon"

/** Dashboard (vet, K-046): overdue and this week's vaccines; hidden when there is none. */
export function DueVaccinesCard() {
  const due = useQuery({
    queryKey: ["vaccinations", "due", "dashboard"],
    queryFn: () => api.get<DueVaccinations>("/vaccinations/due?window=all&limit=50"),
  })
  const counts = due.data?.counts
  // "all" runs 30 days ahead; the card shows what needs a call this week.
  const rows = (due.data?.rows ?? []).filter((r) => r.daysLeft <= 7)
  if (!rows.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Syringe className="size-4 text-primary" /> Yaklaşan aşılar
        </CardTitle>
        <CardDescription>
          {counts?.week ?? 0} bu hafta
          {counts?.overdue ? ` · ${counts.overdue} gecikmiş` : ""}
          {counts?.remind_again ? (
            <>
              {" · "}
              <Link
                href="/vaccinations?pencere=remind_again"
                className="text-primary hover:underline"
              >
                {counts.remind_again} tekrar hatırlatılacak
              </Link>
            </>
          ) : null}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link href={counts?.overdue ? "/vaccinations?pencere=overdue" : "/vaccinations"}>
              Tümü <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {rows.slice(0, 6).map((r) => (
          <Link
            key={r.id}
            href={`/patients/${r.patient.id}?tab=vaccines`}
            className="flex items-center gap-2 rounded-md hover:underline"
          >
            <SpeciesIcon species={r.patient.species} className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{r.patient.name}</span>
              <span className="text-muted-foreground">
                {" "}
                · {r.name}
                {r.packageName ? ` (${r.packageName})` : ""}
                {r.owner ? ` · ${r.owner.name}` : ""}
              </span>
            </span>
            <span
              className={cn(
                "shrink-0 text-xs tabular-nums",
                r.daysLeft < 0 ? "text-destructive" : "text-muted-foreground",
              )}
              title={formatDate(r.nextDueOn)}
            >
              {dueText(r.nextDueOn)}
            </span>
          </Link>
        ))}
      </CardContent>
    </Card>
  )
}
