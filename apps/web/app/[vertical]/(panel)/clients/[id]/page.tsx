import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { ClientDetail } from "./client-detail"

export const metadata: Metadata = { title: "Sahip kartı" }

export default function ClientPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ClientDetail />
    </Suspense>
  )
}
