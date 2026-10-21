"use client"

import { Moon, Sun } from "lucide-react"

// Same storage key as the panel (apps/web/lib/theme-script.ts); runs before first paint.
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light"}catch(_){}})()`

function apply(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark)
  document.documentElement.style.colorScheme = dark ? "dark" : "light"
  try {
    localStorage.setItem("theme", dark ? "dark" : "light")
  } catch {
    // private mode: the choice lasts for this page only
  }
}

/**
 * Runs `update` as a view transition whose new look spreads from `from` as a
 * growing circle (theme switch, dental ↔ vet colours). Browsers without the
 * View Transitions API, and reduced motion, switch at once.
 */
export function revealFrom(from: Element, update: () => void) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update()
    return
  }
  const { left, top, width, height } = from.getBoundingClientRect()
  const x = left + width / 2
  const y = top + height / 2
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(update).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      {
        duration: 550,
        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        pseudoElement: "::view-transition-new(root)",
      },
    )
  })
}

export function ThemeToggle() {
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const dark = !document.documentElement.classList.contains("dark")
    revealFrom(e.currentTarget, () => apply(dark))
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Temayı değiştir"
      className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Sun className="size-4 dark:hidden" />
      <Moon className="hidden size-4 dark:block" />
    </button>
  )
}
