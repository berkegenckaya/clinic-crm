// Server-safe (no "use client"): read by the proxy, root layout and client components.
import type { ClinicVertical } from "@clinic/contracts"

export type { ClinicVertical }

export type BrandInfo = {
  name: string
  /** Shown under the name on the auth pages. */
  tagline: string
  description: string
}

/**
 * One app, two products (K-044): the brand follows the host before login and
 * the clinic's vertical after. The vet product name is not decided yet
 * (ACIK_SORULAR), so it comes from the environment.
 */
export const BRANDS: Record<ClinicVertical, BrandInfo> = {
  dental: {
    name: "Clinic CRM",
    tagline: "Diş kliniği yönetimi",
    description: "Diş kliniği yönetim sistemi",
  },
  vet: {
    name: process.env.NEXT_PUBLIC_VET_BRAND_NAME || "Clinic CRM Vet",
    tagline: "Veteriner kliniği yönetimi",
    description: "Veteriner kliniği yönetim sistemi",
  },
}

/** `VET_HOST` in production; any `vet.` host (e.g. vet.localhost:3000) locally. */
export function verticalForHost(host: string | null): ClinicVertical {
  if (!host) return "dental"
  const vetHost = process.env.VET_HOST
  return host === vetHost || host.startsWith("vet.") ? "vet" : "dental"
}
