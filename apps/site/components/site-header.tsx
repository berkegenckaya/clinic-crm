"use client"

import { Menu } from "lucide-react"
import { useEffect, useState } from "react"
import { Logo } from "@/components/logo"
import { ThemeToggle } from "@/components/theme"

type NavLink = { href: string; label: string }

/**
 * Full-width and transparent at the top; once the page scrolls it shrinks
 * into a floating, blurred bar. The link of the section in view is marked.
 */
export function SiteHeader({
  name,
  vetName,
  nav,
  quote,
  ctaClass,
}: {
  name: string
  vetName: string
  nav: NavLink[]
  quote: string
  ctaClass: string
}) {
  const [scrolled, setScrolled] = useState(false)
  const [active, setActive] = useState("#")

  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 12)
      // The last section whose top has passed under the bar.
      let current = "#"
      for (const { href } of nav) {
        const el = href.startsWith("#") && href.length > 1 && document.querySelector(href)
        if (el && el.getBoundingClientRect().top < 120) current = href
      }
      setActive(current)
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [nav])

  const links = [{ href: "#", label: "Ana sayfa" }, ...nav]

  return (
    <header
      className={`sticky top-0 z-30 px-3 transition-[padding] duration-300 ${scrolled ? "pt-3" : "pt-1"}`}
    >
      <div
        className={`mx-auto flex items-center gap-6 border transition-all duration-300 ${
          scrolled
            ? "h-14 max-w-5xl rounded-2xl border-border bg-background/75 px-4 shadow-lg backdrop-blur-md"
            : "h-16 max-w-6xl rounded-none border-transparent px-1 md:px-3"
        }`}
      >
        <a href="#" aria-label={name}>
          <Logo name={name} vetName={vetName} />
        </a>
        <nav className="hidden flex-1 items-center justify-center gap-1 md:flex">
          {links.map((n) => (
            <a
              key={n.href}
              href={n.href}
              aria-current={active === n.href ? "true" : undefined}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current]:bg-muted aria-[current]:text-foreground"
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <ThemeToggle />
          <span className="hidden sm:block">
            <a href={quote} className={`${ctaClass} h-9`}>
              Teklif alın
            </a>
          </span>
          <details className="group relative md:hidden">
            <summary
              aria-label="Menü"
              className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full hover:bg-muted"
            >
              <Menu className="size-5" />
            </summary>
            <nav className="absolute right-0 mt-2 flex w-48 flex-col rounded-xl border bg-card p-2 shadow-lg">
              {nav.map((n) => (
                <a
                  key={n.href}
                  href={n.href}
                  className="rounded-lg px-3 py-2 text-sm hover:bg-muted"
                >
                  {n.label}
                </a>
              ))}
              <a
                href={quote}
                className="rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-muted"
              >
                Teklif alın
              </a>
            </nav>
          </details>
        </div>
      </div>
    </header>
  )
}
