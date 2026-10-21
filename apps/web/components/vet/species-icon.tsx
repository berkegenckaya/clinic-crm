import { Bird, Cat, Dog, PawPrint, Rabbit, Rat, Turtle, type LucideIcon } from "lucide-react"
import type { Species } from "@clinic/contracts"

const ICONS: Record<Species, LucideIcon> = {
  cat: Cat,
  dog: Dog,
  bird: Bird,
  rabbit: Rabbit,
  rodent: Rat,
  reptile: Turtle,
  other: PawPrint,
}

export function SpeciesIcon({
  species,
  className,
}: {
  species: Species | null | undefined
  className?: string
}) {
  const Icon = species ? ICONS[species] : PawPrint
  return <Icon className={className} aria-hidden />
}
