import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { ClientList } from "./client-list"

export const metadata: Metadata = { title: "Sahipler" }

export default function ClientsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ClientList />
    </Suspense>
  )
}
