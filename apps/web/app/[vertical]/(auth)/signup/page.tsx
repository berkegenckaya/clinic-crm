"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import type { z } from "zod"
import { signupSchema } from "@clinic/contracts"
import { TextField } from "@/components/form-field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { useVertical } from "@/components/vertical-provider"
import { routeAfterAuth } from "@/lib/after-auth"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

export default function SignupPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  // The product the visitor signed up on decides the clinic's vertical (K-044).
  const vertical = useVertical()
  const form = useForm<z.input<typeof signupSchema>, unknown, z.output<typeof signupSchema>>({
    resolver: zodResolver(signupSchema),
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    try {
      await api.post("/auth/signup", { ...values, vertical })
      // Owners must enrol two-factor authentication before using the panel.
      router.replace(await routeAfterAuth(queryClient, "/dashboard"))
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  return (
    <form onSubmit={onSubmit} className="grid gap-6" noValidate>
      <div className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Kliniğinizi kaydedin</h1>
        <p className="text-sm text-muted-foreground">
          14 gün ücretsiz deneyin, kredi kartı gerekmez.
        </p>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        <TextField
          label="Klinik adı"
          autoFocus
          placeholder={
            vertical === "vet" ? "Örn. Pati Veteriner Kliniği" : "Örn. Gülüş Ağız ve Diş Sağlığı"
          }
          registration={form.register("clinicName")}
          error={errors.clinicName}
        />
        <TextField
          label="Adınız soyadınız"
          autoComplete="name"
          registration={form.register("fullName")}
          error={errors.fullName}
        />
        <TextField
          label="E-posta"
          type="email"
          autoComplete="email"
          registration={form.register("email")}
          error={errors.email}
        />
        <TextField
          label="Şifre"
          type="password"
          autoComplete="new-password"
          description="En az 10 karakter. Uzun bir cümle en güvenli seçenektir."
          registration={form.register("password")}
          error={errors.password}
        />
      </FieldGroup>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? <Spinner /> : null} Hesap oluştur
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Zaten hesabınız var mı?{" "}
        <Link
          href="/login"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Giriş yapın
        </Link>
      </p>
    </form>
  )
}
