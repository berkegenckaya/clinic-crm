"use client"

import { useQueryClient } from "@tanstack/react-query"
import { Building2, ChevronRight } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { ME_KEY, useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { ROLE_LABELS } from "@/lib/format"

export default function SelectClinicPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: me, isLoading } = useMe()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const choose = async (clinicId: string) => {
    setBusy(clinicId)
    setError(null)
    try {
      await api.post("/auth/switch-clinic", { clinicId })
      // Every cached query belongs to the previous clinic.
      queryClient.clear()
      await queryClient.invalidateQueries({ queryKey: ME_KEY })
      router.replace("/dashboard")
    } catch (e) {
      setError(errorMessage(e))
      setBusy(null)
    }
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Klinik seçin</h1>
        <p className="text-sm text-muted-foreground">Birden fazla klinikte çalışıyorsunuz.</p>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid gap-2">
        {isLoading
          ? Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-16" />)
          : me?.clinics.map((c) => (
              <button
                key={c.clinicId}
                type="button"
                onClick={() => choose(c.clinicId)}
                disabled={!!busy}
                className="flex items-center gap-3 rounded-lg border bg-card p-3 text-left shadow-xs transition hover:border-primary/50 hover:bg-accent/40 disabled:opacity-60"
              >
                <span className="flex size-10 items-center justify-center rounded-md bg-accent text-accent-foreground">
                  <Building2 className="size-5" />
                </span>
                <span className="grid flex-1 gap-0.5">
                  <span className="font-medium">{c.clinicName}</span>
                  <span className="text-xs text-muted-foreground">{ROLE_LABELS[c.role]}</span>
                </span>
                {c.clinicStatus === "suspended" ? (
                  <Badge variant="destructive">Askıda</Badge>
                ) : null}
                {busy === c.clinicId ? (
                  <Spinner />
                ) : (
                  <ChevronRight className="size-4 text-muted-foreground" />
                )}
              </button>
            ))}
      </div>
    </div>
  )
}
