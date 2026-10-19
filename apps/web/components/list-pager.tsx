"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Client-side paging for long lists so a page never runs to the bottom of the
 * screen. The page resets when the list shrinks below it (filter change) or
 * when `resetKey` changes.
 */
export function usePages<T>(items: readonly T[] | undefined, size = 20, resetKey?: unknown) {
  const [state, setState] = useState({ page: 0, key: resetKey })
  const list = items ?? []
  const pages = Math.max(1, Math.ceil(list.length / size))
  const current = Math.min(Object.is(state.key, resetKey) ? state.page : 0, pages - 1)
  return {
    rows: list.slice(current * size, (current + 1) * size),
    page: current,
    pages,
    total: list.length,
    size,
    setPage: (page: number) => setState({ page, key: resetKey }),
  }
}

/** Page numbers to show: first, last and the current one with its neighbours. */
function pageLinks(page: number, pages: number): (number | "gap")[] {
  const shown = [...new Set([0, page - 1, page, page + 1, pages - 1])]
    .filter((p) => p >= 0 && p < pages)
    .sort((a, b) => a - b)
  const out: (number | "gap")[] = []
  for (const p of shown) {
    const prev = out.at(-1)
    if (typeof prev === "number" && p - prev === 2) out.push(prev + 1)
    else if (typeof prev === "number" && p - prev > 2) out.push("gap")
    out.push(p)
  }
  return out
}

/** "1–25 / 260 hasta   ‹ Önceki 1 2 3 … 11 Sonraki ›" (page is 0-based). */
export function ListPager({
  page,
  pages,
  total,
  size,
  setPage,
  label,
  className,
}: Pick<ReturnType<typeof usePages>, "page" | "pages" | "total" | "size" | "setPage"> & {
  /** Noun after the count, e.g. "hasta". */
  label?: string
  className?: string
}) {
  if (pages <= 1) return null
  const from = page * size + 1
  const to = Math.min(total, (page + 1) * size)
  return (
    <nav
      aria-label="Sayfalar"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 pt-3 text-sm text-muted-foreground",
        className,
      )}
    >
      <span className="tabular-nums">
        {from}–{to} / {total}
        {label ? ` ${label}` : null}
      </span>
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Önceki sayfa"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft /> <span className="hidden sm:inline">Önceki</span>
        </Button>
        <span className="min-w-12 text-center tabular-nums sm:hidden">
          {page + 1} / {pages}
        </span>
        {pageLinks(page, pages).map((p, i) =>
          p === "gap" ? (
            <span key={`gap${i}`} className="hidden w-6 text-center sm:inline" aria-hidden>
              …
            </span>
          ) : (
            <Button
              key={p}
              size="icon-sm"
              variant={p === page ? "outline" : "ghost"}
              className="hidden tabular-nums sm:inline-flex"
              aria-label={`Sayfa ${p + 1}`}
              aria-current={p === page ? "page" : undefined}
              onClick={() => setPage(p)}
            >
              {p + 1}
            </Button>
          ),
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-label="Sonraki sayfa"
          disabled={page >= pages - 1}
          onClick={() => setPage(page + 1)}
        >
          <span className="hidden sm:inline">Sonraki</span> <ChevronRight />
        </Button>
      </div>
    </nav>
  )
}
