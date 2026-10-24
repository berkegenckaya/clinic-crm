"use client"

import { UserPlus } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { CLINIC_NAV, MAIN_NAV, type NavItem, navTitle } from "@/lib/nav"
import type { Me } from "@/lib/types"
import { useVertical } from "@/components/vertical-provider"
import { ClinicSwitcher } from "./clinic-switcher"
import { NavUser } from "./nav-user"

function NavGroup({ label, items, me }: { label?: string; items: NavItem[]; me: Me }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  const vertical = useVertical()
  const visible = items.filter(
    (i) =>
      (!i.permission || [i.permission].flat().some((p) => me.permissions.includes(p))) &&
      (!i.verticals || i.verticals.includes(vertical)),
  )
  if (!visible.length) return null

  return (
    <SidebarGroup>
      {label ? <SidebarGroupLabel>{label}</SidebarGroupLabel> : null}
      <SidebarGroupContent>
        <SidebarMenu>
          {visible.map((item) => {
            const { href, icon: Icon, soon } = item
            const title = navTitle(item, vertical)
            return (
              <SidebarMenuItem key={href}>
                {soon ? (
                  <SidebarMenuButton
                    tooltip={`${title} · Yakında`}
                    aria-disabled
                    className="cursor-default opacity-50"
                  >
                    <Icon />
                    <span>{title}</span>
                    <Badge
                      variant="outline"
                      className="ml-auto h-5 border-sidebar-border px-1.5 text-[10px] text-sidebar-foreground/70"
                    >
                      Yakında
                    </Badge>
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton
                    asChild
                    tooltip={title}
                    isActive={pathname === href || pathname.startsWith(`${href}/`)}
                  >
                    <Link href={href} onNavigate={() => setOpenMobile(false)}>
                      <Icon />
                      <span>{title}</span>
                    </Link>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

export function AppSidebar({ me }: { me: Me }) {
  const { setOpenMobile } = useSidebar()
  const canAddPatient = me.permissions.includes("patients.write")

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <ClinicSwitcher me={me} />
      </SidebarHeader>
      <SidebarContent>
        {canAddPatient ? (
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Yeni hasta"
                  className="bg-sidebar-primary text-sidebar-primary-foreground shadow-sm hover:bg-sidebar-primary/90 hover:text-sidebar-primary-foreground active:bg-sidebar-primary/90 active:text-sidebar-primary-foreground"
                >
                  <Link href="/patients?new=1" onNavigate={() => setOpenMobile(false)}>
                    <UserPlus />
                    <span>Yeni hasta</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        ) : null}
        <NavGroup items={MAIN_NAV} me={me} />
        <NavGroup label="Klinik" items={CLINIC_NAV} me={me} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser me={me} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
