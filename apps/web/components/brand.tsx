"use client"

import { PawPrint } from "lucide-react"
import { useBrand, useVertical } from "@/components/vertical-provider"
import { cn } from "@/lib/utils"

/** Tooth mark (lucide has no tooth icon); same stroke style as lucide. */
export function ToothIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("size-4", className)}
    >
      <path d="M7 3C4.5 3 3 5 3 7.5c0 2 .8 3.5 1.5 5 .6 1.4.8 3 1 4.5.3 2.2 1 4 2.3 4 1.4 0 1.7-2 2-3.5.3-1.4.8-2.5 2.2-2.5s1.9 1.1 2.2 2.5c.3 1.5.6 3.5 2 3.5 1.3 0 2-1.8 2.3-4 .2-1.5.4-3.1 1-4.5.7-1.5 1.5-3 1.5-5C21 5 19.5 3 17 3c-1.8 0-3 1-5 1S8.8 3 7 3Z" />
    </svg>
  )
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground",
        className,
      )}
    >
      {useVertical() === "vet" ? (
        <PawPrint className="size-4.5" aria-hidden />
      ) : (
        <ToothIcon className="size-4.5" />
      )}
    </div>
  )
}

/** `tagline`: the product line under the name ("Diş kliniği yönetimi"). */
export function Brand({ subtitle, tagline }: { subtitle?: string; tagline?: boolean }) {
  const brand = useBrand()
  subtitle ??= tagline ? brand.tagline : undefined
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark />
      <div className="grid leading-tight">
        <span className="truncate font-semibold tracking-tight">{brand.name}</span>
        {subtitle ? <span className="truncate text-xs opacity-70">{subtitle}</span> : null}
      </div>
    </div>
  )
}
