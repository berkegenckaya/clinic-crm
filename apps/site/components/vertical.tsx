"use client"

import { PawPrint } from "lucide-react"
import { useSyncExternalStore } from "react"
import { ToothIcon } from "@/components/logo"
import { revealFrom } from "@/components/theme"

// The chosen product lives on <html data-vertical> (the CSS `vet:` variant reads
// it); components read and write it here, so they stay in step.

export type Vertical = "dental" | "vet"

const read = (): Vertical =>
  document.documentElement.dataset.vertical === "vet" ? "vet" : "dental"

function subscribe(onChange: () => void) {
  const mo = new MutationObserver(onChange)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-vertical"] })
  return () => mo.disconnect()
}

export function useVertical() {
  return useSyncExternalStore(subscribe, read, () => "dental" as const)
}

/** The whole page takes the chosen product's colours (vet: green, K-044). */
export function chooseVertical(v: Vertical, from: Element) {
  if (v === read()) return
  revealFrom(from, () => {
    document.documentElement.dataset.vertical = v
  })
}

/** A link with ?v=vet (sent to vet clinics) opens on the vet look; the static HTML is dental. */
export function applyUrlVertical() {
  if (new URLSearchParams(location.search).get("v") === "vet") {
    document.documentElement.dataset.vertical = "vet"
  }
}

const VERTICALS = [
  { id: "dental", label: "Diş kliniği", Icon: ToothIcon },
  { id: "vet", label: "Veteriner kliniği", Icon: PawPrint },
] as const

/** Diş / Veteriner pill; switches the whole site. */
export function VerticalSwitch({ label }: { label: string }) {
  const vertical = useVertical()
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex rounded-full border bg-card p-1 shadow-xs"
    >
      {VERTICALS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={vertical === id}
          onClick={(e) => chooseVertical(id, e.currentTarget)}
          className="inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium text-muted-foreground transition-colors aria-selected:bg-primary aria-selected:text-primary-foreground"
        >
          <Icon className="size-4" />
          {label}
        </button>
      ))}
    </div>
  )
}
