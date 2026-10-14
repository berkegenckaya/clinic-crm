"use client"

import { CircleCheck } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { TextField } from "@/components/form-field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

type Values = { password: string; confirm: string }

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? ""
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<Values>()

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null)
    try {
      await api.post("/auth/password/reset", { token, password })
      setDone(true)
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  if (done) {
    return (
      <div className="grid gap-4">
        <CircleCheck className="size-10 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">Şifreniz değiştirildi</h1>
        <p className="text-sm text-muted-foreground">
          Güvenliğiniz için tüm cihazlardaki oturumlar kapatıldı. Yeni şifrenizle giriş yapın.
        </p>
        <Button asChild>
          <Link href="/login">Giriş yap</Link>
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-6" noValidate>
      <div className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Yeni şifre belirleyin</h1>
        <p className="text-sm text-muted-foreground">En az 10 karakter.</p>
      </div>
      {error || !token ? (
        <Alert variant="destructive">
          <AlertDescription>
            {error ?? "Bağlantı eksik. E-postadaki bağlantıyı kullanın."}
          </AlertDescription>
        </Alert>
      ) : null}
      <TextField
        label="Yeni şifre"
        type="password"
        autoComplete="new-password"
        autoFocus
        registration={form.register("password", {
          minLength: { value: 10, message: "En az 10 karakter" },
        })}
        error={form.formState.errors.password}
      />
      <TextField
        label="Yeni şifre (tekrar)"
        type="password"
        autoComplete="new-password"
        registration={form.register("confirm", {
          validate: (v, all) => v === all.password || "Şifreler eşleşmiyor",
        })}
        error={form.formState.errors.confirm}
      />
      <Button type="submit" disabled={!token || form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Spinner /> : null} Şifreyi değiştir
      </Button>
    </form>
  )
}
