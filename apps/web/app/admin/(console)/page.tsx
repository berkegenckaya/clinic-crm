import type { Metadata } from "next"
import { AdminOverview } from "./overview"

export const metadata: Metadata = { title: "Platform · Genel bakış" }

export default function AdminOverviewPage() {
  return <AdminOverview />
}
