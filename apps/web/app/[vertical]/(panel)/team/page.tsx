import type { Metadata } from "next"
import { Team } from "./team"

export const metadata: Metadata = { title: "Ekip" }

export default function TeamPage() {
  return <Team />
}
