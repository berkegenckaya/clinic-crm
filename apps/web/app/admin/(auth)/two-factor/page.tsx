"use client"

import { ShieldCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { TotpEnrollment } from "@/components/totp-enrollment"

export default function AdminTwoFactorPage() {
  const router = useRouter()
  const done = () => {
    const next = new URLSearchParams(window.location.search).get("next")
    router.replace(next?.startsWith("/admin") ? next : "/admin")
  }
  return (
    <div className="grid gap-6">
      <div className="grid gap-1.5">
        <ShieldCheck className="mb-1 size-8 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">İki adımlı doğrulamayı açın</h1>
        <p className="text-sm text-muted-foreground">
          Platform hesapları için zorunludur; açılmadan panele girilemez.
        </p>
      </div>
      <TotpEnrollment platform onDone={done} />
    </div>
  )
}
