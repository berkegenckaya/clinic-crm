"use client"

import { useQuery } from "@tanstack/react-query"
import { MessageSquare, RefreshCw, Sparkles } from "lucide-react"
import type { AssistantPatientSummary } from "@clinic/contracts"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { openAssistant, useAssistant } from "@/lib/assistant"
import { errorMessage } from "@/lib/errors"
import { timeOf } from "@/lib/calendar"

/**
 * "AI özet" on the patient's Bilgiler tab (K-028): a few sentences on visits,
 * treatments and account, written on request (one model call). The model
 * never sees the patient's name or medical history.
 */
export function PatientSummaryCard({ patientId }: { patientId: string }) {
  const { ready } = useAssistant()
  const summary = useQuery({
    queryKey: ["assistant-summary", patientId],
    queryFn: () =>
      api.post<AssistantPatientSummary>(`/assistant/patients/${patientId}/summary`, {}),
    enabled: false,
    staleTime: Infinity,
    retry: false,
  })
  if (!ready) return null
  const data = summary.data
  const loading = summary.isFetching

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" /> AI özet
        </CardTitle>
        <CardDescription>
          {data
            ? `${timeOf(data.generatedAt)} itibarıyla · yapay zekâ yanılabilir`
            : "Ziyaret, tedavi ve hesap bilgilerinden kısa özet"}
        </CardDescription>
        <CardAction className="flex gap-1">
          {data ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground"
                aria-label="Asistana sor"
                title="Asistana sor"
                onClick={() => openAssistant()}
              >
                <MessageSquare />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground"
                aria-label="Özeti yenile"
                title="Özeti yenile"
                disabled={loading}
                onClick={() => void summary.refetch()}
              >
                <RefreshCw className={loading ? "animate-spin" : undefined} />
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void summary.refetch()}
            >
              <Sparkles /> {loading ? "Hazırlanıyor…" : "Özet çıkar"}
            </Button>
          )}
        </CardAction>
      </CardHeader>
      {loading && !data ? (
        <CardContent className="grid gap-2">
          <Skeleton className="h-4" />
          <Skeleton className="h-4 w-4/5" />
        </CardContent>
      ) : summary.error ? (
        <CardContent>
          <p className="text-sm text-destructive">{errorMessage(summary.error)}</p>
        </CardContent>
      ) : data ? (
        <CardContent>
          <p className="text-sm leading-relaxed">{data.text}</p>
        </CardContent>
      ) : null}
    </Card>
  )
}
