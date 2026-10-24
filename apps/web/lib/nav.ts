import type { ClinicVertical, Permission } from "@clinic/contracts"
import {
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  Contact,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareText,
  Package,
  PieChart,
  Settings,
  ShieldCheck,
  Sparkles,
  Syringe,
  UserRound,
  Users,
  Wallet,
} from "lucide-react"

export type NavItem = {
  title: string
  href: string
  icon: LucideIcon
  /** Hidden when the current role has none of them (UI only; the API enforces). */
  permission?: Permission | Permission[]
  /** Planned module: shown disabled with a "Yakında" badge, no fake data. */
  soon?: boolean
  /** Only in clinics of these kinds (K-044); all when left out. */
  verticals?: ClinicVertical[]
  /** Title in vet clinics when the dental word does not fit (K-053). */
  vetTitle?: string
}

export const navTitle = (i: NavItem, vertical: ClinicVertical) =>
  (vertical === "vet" && i.vetTitle) || i.title

export const MAIN_NAV: NavItem[] = [
  { title: "Gösterge paneli", href: "/dashboard", icon: LayoutDashboard },
  { title: "AI asistan", href: "/assistant", icon: Sparkles },
  {
    title: "Randevular",
    href: "/appointments",
    icon: CalendarDays,
    permission: "appointments.read",
  },
  { title: "Hastalar", href: "/patients", icon: UserRound, permission: "patients.read" },
  {
    title: "Sahipler",
    href: "/clients",
    icon: Contact,
    permission: "patients.read",
    verticals: ["vet"],
  },
  {
    title: "Aşılar",
    href: "/vaccinations",
    icon: Syringe,
    permission: "clinical.read",
    verticals: ["vet"],
  },
  {
    title: "Tedaviler",
    href: "/treatments",
    icon: ClipboardList,
    permission: "clinical.read",
    // Vet services get their own patient tab first (K-044, V1).
    verticals: ["dental"],
  },
  { title: "Finans", href: "/finance", icon: Wallet, permission: "finance.read" },
  { title: "Stok", href: "/inventory", icon: Package, permission: "inventory.read" },
  {
    title: "İletişim",
    href: "/messages",
    icon: MessageSquareText,
    permission: "messages.send",
  },
  {
    title: "Raporlar",
    href: "/reports",
    icon: PieChart,
    permission: ["reports.view", "reports.own"],
  },
]

export const CLINIC_NAV: NavItem[] = [
  { title: "Ekip", href: "/team", icon: Users },
  {
    title: "Şubeler ve üniteler",
    vetTitle: "Şubeler ve odalar",
    href: "/branches",
    icon: Building2,
  },
  { title: "Klinik ayarları", href: "/settings", icon: Settings },
]

export const ACCOUNT_NAV: NavItem[] = [
  { title: "Bildirimler", href: "/notifications", icon: Bell },
  { title: "Güvenlik", href: "/security", icon: ShieldCheck },
]

/** Breadcrumb title for a path (first matching nav prefix). */
export function titleFor(pathname: string, vertical: ClinicVertical): string | undefined {
  const item = [...MAIN_NAV, ...CLINIC_NAV, ...ACCOUNT_NAV].find(
    (i) => pathname === i.href || pathname.startsWith(`${i.href}/`),
  )
  return item && navTitle(item, vertical)
}
