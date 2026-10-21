import { PawPrint } from "lucide-react"

/** Tooth mark (lucide has no tooth icon), same as the panel's (apps/web/components/brand.tsx). */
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
      className={className}
    >
      <path d="M7 3C4.5 3 3 5 3 7.5c0 2 .8 3.5 1.5 5 .6 1.4.8 3 1 4.5.3 2.2 1 4 2.3 4 1.4 0 1.7-2 2-3.5.3-1.4.8-2.5 2.2-2.5s1.9 1.1 2.2 2.5c.3 1.5.6 3.5 2 3.5 1.3 0 2-1.8 2.3-4 .2-1.5.4-3.1 1-4.5.7-1.5 1.5-3 1.5-5C21 5 19.5 3 17 3c-1.8 0-3 1-5 1S8.8 3 7 3Z" />
    </svg>
  )
}

/** Tooth and the dental name; paw and the vet name while the vet look is on. */
export function Logo({ name, vetName }: { name: string; vetName?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ToothIcon className="size-4.5 vet:hidden" />
        <PawPrint className="hidden size-4.5 vet:block" aria-hidden="true" />
      </span>
      {name && (
        <span className="text-lg font-semibold tracking-tight whitespace-nowrap">
          <span className={vetName ? "vet:hidden" : ""}>{name}</span>
          {vetName && <span className="hidden vet:inline">{vetName}</span>}
        </span>
      )}
    </span>
  )
}
