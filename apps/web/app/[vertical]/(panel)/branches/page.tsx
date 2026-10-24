import type { Metadata } from "next"
import { vertical } from "next/root-params"
import { Branches } from "./branches"

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await vertical()) === "vet" ? "Şubeler ve odalar" : "Şubeler ve üniteler" }
}

export default function BranchesPage() {
  return <Branches />
}
