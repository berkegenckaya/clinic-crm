import type { Metadata } from "next"
import { SystemPage } from "./system"

export const metadata: Metadata = { title: "Platform · Sistem" }

export default function AdminSystemPage() {
  return <SystemPage />
}
