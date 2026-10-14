import type { Metadata } from "next"
import { Suspense } from "react"
import { ResetPasswordForm } from "./reset-form"

export const metadata: Metadata = { title: "Şifre sıfırla" }

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  )
}
