"use client"

import { createContext, useContext, useEffect } from "react"
import { BRANDS, type BrandInfo, type ClinicVertical } from "@/lib/vertical"

const VerticalContext = createContext<ClinicVertical>("dental")

/**
 * Root layout provides the host's vertical; the panel overrides it with the
 * selected clinic's. The <html data-vertical> attribute picks the theme tokens.
 */
export function VerticalProvider({
  value,
  children,
}: {
  value: ClinicVertical
  children: React.ReactNode
}) {
  useEffect(() => {
    const root = document.documentElement
    const previous = root.dataset.vertical
    root.dataset.vertical = value
    // Leaving the panel (logout) brings back the host's brand.
    return () => {
      if (previous) root.dataset.vertical = previous
    }
  }, [value])
  return <VerticalContext value={value}>{children}</VerticalContext>
}

export const useVertical = () => useContext(VerticalContext)
export const useBrand = (): BrandInfo => BRANDS[useVertical()]
