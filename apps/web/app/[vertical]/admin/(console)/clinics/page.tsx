import type { Metadata } from "next"
import { ClinicList } from "./clinic-list"

export const metadata: Metadata = { title: "Platform · Klinikler" }

export default function AdminClinicsPage() {
  return <ClinicList />
}
