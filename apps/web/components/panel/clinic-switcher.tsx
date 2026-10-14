"use client"

import { Check, ChevronsUpDown } from "lucide-react"
import { BrandMark } from "@/components/brand"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import type { Me } from "@/lib/types"
import { ROLE_LABELS } from "@/lib/format"
import { useSessionActions } from "./use-session-actions"

export function ClinicSwitcher({ me }: { me: Me }) {
  const { isMobile } = useSidebar()
  const { switchClinic } = useSessionActions()
  const current = me.clinics.find((c) => c.clinicId === me.currentClinicId)

  const header = (
    <>
      <BrandMark />
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-semibold">{current?.clinicName ?? "Clinic CRM"}</span>
        <span className="truncate text-xs opacity-70">{me.role ? ROLE_LABELS[me.role] : ""}</span>
      </div>
    </>
  )

  if (me.clinics.length < 2) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" className="pointer-events-none">
            {header}
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              {header}
              <ChevronsUpDown className="ml-auto size-4 opacity-70" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
            side={isMobile ? "bottom" : "right"}
            align="start"
          >
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              Klinikler
            </DropdownMenuLabel>
            {me.clinics.map((c) => (
              <DropdownMenuItem
                key={c.clinicId}
                onSelect={() => c.clinicId !== me.currentClinicId && switchClinic(c.clinicId)}
              >
                <div className="grid flex-1 leading-tight">
                  <span className="truncate">{c.clinicName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {ROLE_LABELS[c.role]}
                  </span>
                </div>
                {c.clinicId === me.currentClinicId ? <Check className="size-4" /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
