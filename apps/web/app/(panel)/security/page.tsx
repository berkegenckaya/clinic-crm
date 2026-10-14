import type { Metadata } from "next"
import { Security } from "./security"

export const metadata: Metadata = { title: "Güvenlik" }

export default function SecurityPage() {
  return <Security />
}
