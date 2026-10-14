"use client"

import { CircleCheck } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { TextField } from "@/components/form-field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

type Values = { fullName: string; password: string }

export function AcceptInvitationForm() {
  const token = useSearchParams().get("token") ?? ""
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<Values>()

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    try {
      await api.post("/invitations/accept", { token, ...values })
      setDone(true)
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  if (done) {
    return (
      <div className="grid gap-4">
        <CircleCheck className="size-10 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">Ekibe katıldınız</h1>
        <p className="text-sm text-muted-foreground">
          Artık e-posta adresiniz ve şifrenizle giriş yapabilirsiniz.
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
        <h1 className="text-2xl font-semibold tracking-tight">Kliniğe davet edildiniz</h1>
        <p className="text-sm text-muted-foreground">
          Hesabınızı oluşturun. Bu e-postayla zaten hesabınız varsa mevcut şifrenizi girin.
        </p>
      </div>
      {error || !token ? (
        <Alert variant="destructive">
          <AlertDescription>{error ?? "Davet bağlantısı eksik."}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        <TextField
          label="Adınız soyadınız"
          autoComplete="name"
          autoFocus
          registration={form.register("fullName", { required: "Zorunlu alan" })}
          error={form.formState.errors.fullName}
        />
        <TextField
          label="Şifre"
          type="password"
          autoComplete="new-password"
          description="Yeni hesap için en az 10 karakter."
          registration={form.register("password", {
            minLength: { value: 10, message: "En az 10 karakter" },
          })}
          error={form.formState.errors.password}
        />
      </FieldGroup>
      <Button type="submit" disabled={!token || form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Spinner /> : null} Daveti kabul et
      </Button>
    </form>
  )
}
