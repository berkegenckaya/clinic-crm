"use client"

import { Monitor, Moon, Sun } from "lucide-react"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Badge } from "@/components/ui/badge"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { QuickSearch } from "@/components/panel/quick-search"
import { useVertical } from "@/components/vertical-provider"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { SHOWCASE } from "@/lib/api"
import { titleFor } from "@/lib/nav"
import { type ThemePreference, useTheme } from "@/lib/theme"

const NEXT: Record<ThemePreference, ThemePreference> = {
  light: "dark",
  dark: "system",
  system: "light",
}
const LABEL: Record<ThemePreference, string> = {
  light: "Açık tema",
  dark: "Koyu tema",
  system: "Sistem teması",
}
const ICON = { light: Sun, dark: Moon, system: Monitor }

export function SiteHeader() {
  const pathname = usePathname()
  const vertical = useVertical()
  const { preference, setTheme } = useTheme()
  const Icon = ICON[preference]

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur md:rounded-t-xl lg:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
      <span className="truncate text-sm font-medium">{titleFor(pathname, vertical) ?? ""}</span>
      <div className="ml-auto flex items-center gap-1">
        <QuickSearch />
        {SHOWCASE && (
          <Badge variant="secondary" className="mr-1 hidden sm:inline-flex">
            Önizleme · örnek veri
          </Badge>
        )}
        <NotificationBell />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(NEXT[preference])}
              aria-label={LABEL[preference]}
            >
              <Icon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{LABEL[preference]}</TooltipContent>
        </Tooltip>
      </div>
    </header>
  )
}
