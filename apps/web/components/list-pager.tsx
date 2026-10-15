"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"

/**
 * Client-side paging for long lists so a page never runs to the bottom of the
 * screen. The page resets when the list shrinks below it (filter change).
 */
export function usePages<T>(items: readonly T[] | undefined, size = 20) {
  const [page, setPage] = useState(0)
  const list = items ?? []
  const pages = Math.max(1, Math.ceil(list.length / size))
  const current = Math.min(page, pages - 1)
  return {
    rows: list.slice(current * size, (current + 1) * size),
    page: current,
    pages,
    total: list.length,
    size,
    setPage,
  }
}

export function ListPager({
  page,
  pages,
  total,
  size,
  setPage,
}: Pick<ReturnType<typeof usePages>, "page" | "pages" | "total" | "size" | "setPage">) {
  if (pages <= 1) return null
  const from = page * size + 1
  const to = Math.min(total, (page + 1) * size)
  return (
    <div className="flex items-center justify-between gap-2 pt-3 text-sm text-muted-foreground">
      <span className="tabular-nums">
        {from}–{to} / {total}
      </span>
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          variant="outline"
          className="size-8"
          aria-label="Önceki sayfa"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <span className="min-w-16 text-center tabular-nums">
          {page + 1} / {pages}
        </span>
        <Button
          size="icon"
          variant="outline"
          className="size-8"
          aria-label="Sonraki sayfa"
          disabled={page >= pages - 1}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}
