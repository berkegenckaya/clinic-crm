"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { MailCheck } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { useForm } from "react-hook-form"
import type { z } from "zod"
import { forgotPasswordSchema } from "@clinic/contracts"
import { TextField } from "@/components/form-field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<
    z.input<typeof forgotPasswordSchema>,
    unknown,
    z.output<typeof forgotPasswordSchema>
  >({
    resolver: zodResolver(forgotPasswordSchema),
  })

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    try {
      await api.post("/auth/password/forgot", values)
      setSent(true)
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  if (sent) {
    return (
      <div className="grid gap-4">
        <MailCheck className="size-10 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">E-postanızı kontrol edin</h1>
        {/* Same answer whether or not the address exists (no account probing). */}
        <p className="text-sm text-muted-foreground">
          Bu adrese kayıtlı bir hesap varsa şifre sıfırlama bağlantısı gönderdik. Bağlantı 1 saat
          geçerlidir.
        </p>
        <Button variant="outline" asChild>
          <Link href="/login">Girişe dön</Link>
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-6" noValidate>
      <div className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Şifremi unuttum</h1>
        <p className="text-sm text-muted-foreground">Hesabınızın e-posta adresini girin.</p>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <TextField
        label="E-posta"
        type="email"
        autoComplete="email"
        autoFocus
        registration={form.register("email")}
        error={form.formState.errors.email}
      />
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Spinner /> : null} Bağlantı gönder
      </Button>
      <Link
        href="/login"
        className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        Girişe dön
      </Link>
    </form>
  )
}
