"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import type { z } from "zod"
import { loginSchema, type PlatformMe } from "@clinic/contracts"
import { TextField } from "@/components/form-field"
import { TotpInput } from "@/components/totp-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { platformApi } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { PLATFORM_ME_KEY } from "@/lib/platform"

type LoginResponse = { mfaRequired: boolean; mfaToken?: string }

/** Only /admin paths are accepted as the target after login. */
const adminNext = (next: string | null) =>
  next && next.startsWith("/admin") && !next.startsWith("/admin/login") ? next : "/admin"

export function AdminLoginForm() {
  const router = useRouter()
  const next = useSearchParams().get("next")
  const queryClient = useQueryClient()
  const [mfaToken, setMfaToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<z.input<typeof loginSchema>, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  })

  // A new admin has no 2FA yet: the first login goes to enrolment.
  const finish = async () => {
    const me = await queryClient.fetchQuery({
      queryKey: PLATFORM_ME_KEY,
      queryFn: () => platformApi.get<PlatformMe>("/platform/auth/me"),
      staleTime: 0,
    })
    router.replace(
      me.mfaVerified
        ? adminNext(next)
        : `/admin/two-factor?next=${encodeURIComponent(adminNext(next))}`,
    )
  }

  const onPassword = form.handleSubmit(async (values) => {
    setError(null)
    try {
      const r = await platformApi.post<LoginResponse>("/platform/auth/login", values)
      if (r.mfaRequired && r.mfaToken) setMfaToken(r.mfaToken)
      else await finish()
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  const onTotp = async (code: string) => {
    setError(null)
    try {
      await platformApi.post("/platform/auth/login/totp", { mfaToken, code })
      await finish()
    } catch (e) {
      setError(errorMessage(e))
      throw e
    }
  }

  if (mfaToken) {
    return (
      <div className="grid gap-6">
        <div className="grid gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">İki adımlı doğrulama</h1>
          <p className="text-sm text-muted-foreground">
            Doğrulama uygulamanızdaki 6 haneli kodu girin.
          </p>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <TotpInput onComplete={onTotp} autoFocus />
        <Button variant="ghost" className="justify-self-start" onClick={() => setMfaToken(null)}>
          <ArrowLeft /> Geri dön
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onPassword} className="grid gap-6" noValidate>
      <div className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Platform girişi</h1>
        <p className="text-sm text-muted-foreground">
          Klinik hesapları buradan girmez; klinik girişi için ana sayfayı kullanın.
        </p>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        <TextField
          label="E-posta"
          type="email"
          autoComplete="email"
          autoFocus
          registration={form.register("email")}
          error={form.formState.errors.email}
        />
        <TextField
          label="Şifre"
          type="password"
          autoComplete="current-password"
          registration={form.register("password")}
          error={form.formState.errors.password}
        />
      </FieldGroup>
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Spinner /> : null} Giriş yap
      </Button>
    </form>
  )
}
