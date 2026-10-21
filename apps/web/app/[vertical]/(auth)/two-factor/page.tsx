"use client"

import { ShieldCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { TotpEnrollment } from "@/components/totp-enrollment"
import { safeNext } from "@/lib/after-auth"

export default function TwoFactorPage() {
  const router = useRouter()
  return (
    <div className="grid gap-6">
      <div className="grid gap-1.5">
        <ShieldCheck className="mb-1 size-8 text-primary" />
        <h1 className="text-2xl font-semibold tracking-tight">İki adımlı doğrulamayı açın</h1>
        <p className="text-sm text-muted-foreground">
          Hasta verilerine erişen klinik sahibi, yönetici ve hekimler için zorunludur (KVKK).
        </p>
      </div>
      <TotpEnrollment
        onDone={() =>
          router.replace(safeNext(new URLSearchParams(window.location.search).get("next")))
        }
      />
    </div>
  )
}
