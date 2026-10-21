import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { Assistant } from "./assistant"

export const metadata: Metadata = { title: "Asistan" }

export default function AssistantPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Assistant />
    </Suspense>
  )
}
