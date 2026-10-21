import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { SupportPatients } from "./support-patients"

export const metadata: Metadata = { title: "Platform · Destek" }

export default function AdminSupportClinicPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SupportPatients />
    </Suspense>
  )
}
