"use client"

import { useQueryClient } from "@tanstack/react-query"
import {
  Activity,
  Building2,
  ChevronsUpDown,
  History,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"
import type { PlatformMe } from "@clinic/contracts"
import { BrandMark } from "@/components/brand"
import { ShellSpinner } from "@/components/panel/panel-shell"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { ApiError, platformApi } from "@/lib/api"
import { initials } from "@/lib/format"
import { PLATFORM_ROLE_LABELS, usePlatformMe } from "@/lib/platform"
import { type ThemePreference, useTheme } from "@/lib/theme"

export const ADMIN_NAV = [
  { title: "Genel bakış", href: "/admin", icon: LayoutDashboard },
  { title: "Klinikler", href: "/admin/clinics", icon: Building2 },
  { title: "Destek erişimi", href: "/admin/support", icon: LifeBuoy },
  { title: "Duyurular", href: "/admin/announcements", icon: Megaphone },
  { title: "Kayıt izi", href: "/admin/audit", icon: History },
  { title: "Sistem", href: "/admin/system", icon: Activity },
] as const

const isActive = (pathname: string, href: string) =>
  href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`)

/**
 * Super Admin shell (K-033). The platform session is separate from any clinic
 * session: no session → /admin/login, 2FA not done → /admin/two-factor.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { data: me, error } = usePlatformMe()

  const redirect = (() => {
    const next = encodeURIComponent(pathname)
    if (error instanceof ApiError && error.status === 401) return `/admin/login?next=${next}`
    if (me && !me.mfaVerified) return `/admin/two-factor?next=${next}`
    return null
  })()

  useEffect(() => {
    if (redirect) router.replace(redirect)
  }, [redirect, router])

  if (!me || redirect) {
    return error && !redirect ? (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-muted-foreground">Sunucuya ulaşılamadı. Sayfayı yenileyin.</p>
      </div>
    ) : (
      <ShellSpinner />
    )
  }

  const title = ADMIN_NAV.find((n) => isActive(pathname, n.href))?.title ?? ""
  return (
    <SidebarProvider>
      <AdminSidebar me={me} />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur md:rounded-t-xl lg:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
          <Badge variant="outline" className="gap-1">
            <ShieldCheck className="size-3" /> Platform
          </Badge>
          <span className="truncate text-sm font-medium">{title}</span>
          <ThemeButton />
        </header>
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Açık", icon: Sun },
  { value: "dark", label: "Koyu", icon: Moon },
  { value: "system", label: "Sistem", icon: Monitor },
]

function ThemeButton() {
  const { preference, setTheme } = useTheme()
  const order: ThemePreference[] = ["light", "dark", "system"]
  const current = THEMES.find((t) => t.value === preference)!
  const Icon = current.icon
  return (
    <Button
      variant="ghost"
      size="icon"
      className="ml-auto"
      aria-label={`${current.label} tema`}
      onClick={() => setTheme(order[(order.indexOf(preference) + 1) % order.length]!)}
    >
      <Icon />
    </Button>
  )
}

function AdminSidebar({ me }: { me: PlatformMe }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/admin" onNavigate={() => setOpenMobile(false)}>
                <BrandMark />
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-semibold">Clinic CRM</span>
                  <span className="truncate text-xs opacity-70">Platform yönetimi</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {ADMIN_NAV.map(({ title, href, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton asChild tooltip={title} isActive={isActive(pathname, href)}>
                    <Link href={href} onNavigate={() => setOpenMobile(false)}>
                      <Icon />
                      <span>{title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <AdminUser me={me} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function AdminUser({ me }: { me: PlatformMe }) {
  const { isMobile } = useSidebar()
  const { preference, setTheme } = useTheme()
  const router = useRouter()
  const queryClient = useQueryClient()

  const logout = async () => {
    await platformApi.post("/platform/auth/logout").catch(() => {})
    queryClient.removeQueries({ queryKey: ["platform"] })
    router.replace("/admin/login")
  }

  const identity = (
    <>
      <Avatar className="size-8 rounded-lg">
        <AvatarFallback className="rounded-lg bg-sidebar-primary text-xs text-sidebar-primary-foreground">
          {initials(me.fullName)}
        </AvatarFallback>
      </Avatar>
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{me.fullName}</span>
        <span className="truncate text-xs opacity-70">{PLATFORM_ROLE_LABELS[me.role]}</span>
      </div>
    </>
  )

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              {identity}
              <ChevronsUpDown className="ml-auto size-4 opacity-70" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
            side={isMobile ? "bottom" : "right"}
            align="end"
          >
            <DropdownMenuLabel className="font-normal">
              <div className="grid text-sm leading-tight">
                <span className="font-medium">{me.fullName}</span>
                <span className="text-xs text-muted-foreground">{me.email}</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Görünüm</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={preference}
              onValueChange={(v) => setTheme(v as ThemePreference)}
            >
              {THEMES.map(({ value, label, icon: Icon }) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  <Icon />
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={logout}>
              <LogOut />
              Çıkış yap
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
