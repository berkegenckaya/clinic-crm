import type { Metadata } from "next"
import { AnnouncementsPage } from "./announcements"

export const metadata: Metadata = { title: "Platform · Duyurular" }

export default function AdminAnnouncementsPage() {
  return <AnnouncementsPage />
}
