import type { Metadata } from "next"
import { AuditPage } from "./audit-page"

export const metadata: Metadata = { title: "Platform · Kayıt izi" }

export default function AdminAuditPage() {
  return <AuditPage />
}
