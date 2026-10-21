"use client"

import { useQuery } from "@tanstack/react-query"
import { ChevronsUpDown, UserPlus } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Spinner } from "@/components/ui/spinner"
import { api, qs } from "@/lib/api"
import { formatPhone } from "@/lib/format"
import type { ClientListItem, OwnerRef } from "@/lib/types"
import { cn } from "@/lib/utils"
import { ownerName } from "@/lib/vet"

export type PickedClient = OwnerRef & { phoneE164: string | null; petCount?: number }

/** Searchable owner select (name, phone or an animal's name), K-045. */
export function ClientPicker({
  value,
  onChange,
  onCreate,
  id,
  invalid,
}: {
  value: PickedClient | null
  onChange: (c: PickedClient) => void
  /** "New owner" row; gets what was typed. */
  onCreate?: (typed: string) => void
  id?: string
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [search, setSearch] = useState("")

  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const results = useQuery({
    queryKey: ["clients", "list", search, 1, 20],
    queryFn: () =>
      api.get<{ items: ClientListItem[]; total: number }>(
        `/clients${qs({ q: search, page: 1, limit: 20 })}`,
      ),
    enabled: open,
  })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
        >
          <span className="truncate">
            {value
              ? `${ownerName(value)}${value.phoneE164 ? ` · ${formatPhone(value.phoneE164)}` : ""}`
              : "Sahip ara veya seçin…"}
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Ad, telefon veya hayvan adı…" value={q} onValueChange={setQ} />
          <CommandList>
            {results.isFetching && !results.data ? (
              <div className="flex justify-center py-6">
                <Spinner className="text-muted-foreground" />
              </div>
            ) : results.data?.items.length === 0 ? (
              <p className="py-5 text-center text-sm text-muted-foreground">Sahip bulunamadı.</p>
            ) : null}
            {results.data?.items.length ? (
              <CommandGroup>
                {results.data.items.map((c) => (
                  <CommandItem
                    key={c.id}
                    value={c.id}
                    onSelect={() => {
                      onChange(c)
                      setOpen(false)
                    }}
                  >
                    <div className="grid flex-1">
                      <span>{ownerName(c)}</span>
                      <span className="text-xs text-muted-foreground">
                        {[
                          c.phoneE164 ? formatPhone(c.phoneE164) : null,
                          c.petCount ? `${c.petCount} hayvan` : "Hayvanı yok",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {onCreate ? (
              <>
                <CommandSeparator />
                <CommandGroup forceMount>
                  <CommandItem
                    value="__create"
                    forceMount
                    onSelect={() => {
                      onCreate(q.trim())
                      setOpen(false)
                    }}
                  >
                    <UserPlus />
                    {q.trim() ? `“${q.trim()}” adıyla yeni sahip` : "Yeni sahip"}
                  </CommandItem>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
