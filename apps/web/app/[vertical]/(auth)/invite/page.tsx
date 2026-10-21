import type { Metadata } from "next"
import { Suspense } from "react"
import { AcceptInvitationForm } from "./accept-form"

export const metadata: Metadata = { title: "Davet" }

export default function InvitationPage() {
  return (
    <Suspense>
      <AcceptInvitationForm />
    </Suspense>
  )
}
