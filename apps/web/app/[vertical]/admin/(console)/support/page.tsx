import type { Metadata } from "next"
import { SupportGrants } from "./support-grants"

export const metadata: Metadata = { title: "Platform · Destek erişimi" }

export default function AdminSupportPage() {
  return <SupportGrants />
}
