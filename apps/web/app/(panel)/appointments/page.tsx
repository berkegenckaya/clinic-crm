import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { Calendar } from "./calendar"

export const metadata: Metadata = { title: "Randevular" }

export default function AppointmentsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Calendar />
    </Suspense>
  )
}
