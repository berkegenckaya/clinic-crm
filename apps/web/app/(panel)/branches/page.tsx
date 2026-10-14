import type { Metadata } from "next"
import { Branches } from "./branches"

export const metadata: Metadata = { title: "Şubeler ve üniteler" }

export default function BranchesPage() {
  return <Branches />
}
