"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import type { z } from "zod"
import { loginSchema } from "@clinic/contracts"
import { TextField } from "@/components/form-field"
import { TotpInput } from "@/components/totp-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { routeAfterAuth } from "@/lib/after-auth"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

type LoginResponse = { mfaRequired: boolean; mfaToken?: string }

export function LoginForm() {
  const router = useRouter()
  const next = useSearchParams().get("next")
  const queryClient = useQueryClient()
  const [mfaToken, setMfaToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<z.input<typeof loginSchema>, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  })

  const finish = async () => router.replace(await routeAfterAuth(queryClient, next))

  const onPassword = form.handleSubmit(async (values) => {
    setError(null)
    try {
      const r = await api.post<LoginResponse>("/auth/login", values)
      if (r.mfaRequired && r.mfaToken) setMfaToken(r.mfaToken)
      else await finish()
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  const onTotp = async (code: string) => {
    setError(null)
    try {
      await api.post("/auth/login/totp", { mfaToken, code })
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
        <h1 className="text-2xl font-semibold tracking-tight">Tekrar hoş geldiniz</h1>
        <p className="text-sm text-muted-foreground">Klinik hesabınıza giriş yapın.</p>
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
        <div className="grid gap-2">
          <TextField
            label="Şifre"
            type="password"
            autoComplete="current-password"
            registration={form.register("password")}
            error={form.formState.errors.password}
          />
          <Link
            href="/forgot-password"
            className="justify-self-end text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            Şifremi unuttum
          </Link>
        </div>
      </FieldGroup>
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Spinner /> : null} Giriş yap
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Hesabınız yok mu?{" "}
        <Link
          href="/signup"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Kliniğinizi kaydedin
        </Link>
      </p>
    </form>
  )
}
