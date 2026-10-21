"use client"

import { useMutation } from "@tanstack/react-query"
import { CircleCheck, CircleX } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

export function VerifyEmail() {
  const token = useSearchParams().get("token")
  const verify = useMutation({
    mutationFn: (t: string) => api.post("/auth/email/verify", { token: t }),
  })
  const { mutate } = verify

  useEffect(() => {
    if (token) mutate(token)
  }, [token, mutate])

  if (verify.isPending || (token && verify.isIdle)) {
    return (
      <div className="flex items-center gap-3 text-muted-foreground">
        <Spinner /> E-posta adresiniz doğrulanıyor…
      </div>
    )
  }
  const ok = verify.isSuccess
  return (
    <div className="grid gap-4">
      {ok ? (
        <CircleCheck className="size-10 text-primary" />
      ) : (
        <CircleX className="size-10 text-destructive" />
      )}
      <h1 className="text-2xl font-semibold tracking-tight">
        {ok ? "E-posta adresiniz doğrulandı" : "Doğrulama başarısız"}
      </h1>
      {!ok ? (
        <p className="text-sm text-muted-foreground">
          {token ? errorMessage(verify.error) : "Bağlantı eksik."}
        </p>
      ) : null}
      <Button asChild>
        <Link href="/dashboard">Panele git</Link>
      </Button>
    </div>
  )
}
