import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { ClinicDetail } from "./clinic-detail"

export const metadata: Metadata = { title: "Platform · Klinik" }

export default function AdminClinicPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ClinicDetail />
    </Suspense>
  )
}
