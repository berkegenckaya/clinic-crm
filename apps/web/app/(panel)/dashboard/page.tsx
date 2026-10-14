import type { Metadata } from "next"
import { Dashboard } from "./dashboard"

export const metadata: Metadata = { title: "Gösterge paneli" }

export default function DashboardPage() {
  return <Dashboard />
}
