"use client"

import { useQuery } from "@tanstack/react-query"
import type {
  AnnouncementLevel,
  ClinicFeature,
  ClinicStatus,
  MemberSupportAction,
  PlatformMe,
  PlatformRole,
} from "@clinic/contracts"
import { platformApi } from "./api"

/**
 * Super Admin panel (/admin, K-033). Separate realm: its own cookies, its own
 * session query. Response shapes come from @clinic/contracts.
 */

export const PLATFORM_ME_KEY = ["platform", "me"] as const

export function usePlatformMe() {
  return useQuery({
    queryKey: PLATFORM_ME_KEY,
    queryFn: () => platformApi.get<PlatformMe>("/platform/auth/me"),
    staleTime: 60_000,
    retry: false,
  })
}

/** UI hint only; the API checks the role again. */
export const canManageClinics = (me: PlatformMe | undefined) =>
  me?.role === "owner" || me?.role === "billing"

/** Clinic account help (K-034): owner and support roles. */
export const canSupportUsers = (me: PlatformMe | undefined) =>
  me?.role === "owner" || me?.role === "support"

export const FEATURE_LABELS: Record<ClinicFeature, { title: string; hint: string }> = {
  assistant: { title: "AI asistan", hint: "Sohbet, brifing özeti, hasta özeti" },
  inventory: { title: "Stok", hint: "Malzemeler, hareketler, tedavi malzemeleri" },
  messaging: { title: "İletişim", hint: "Hatırlatmalar ve hasta mesajları" },
  reports: { title: "Raporlar", hint: "Klinik ve hekim raporları" },
}

export const MEMBER_ACTION_LABELS: Record<
  MemberSupportAction,
  { title: string; confirm: string; done: string }
> = {
  "password-reset": {
    title: "Şifre sıfırlama bağlantısı gönder",
    confirm: "Kullanıcının e-postasına 1 saat geçerli bir şifre sıfırlama bağlantısı gider.",
    done: "Şifre sıfırlama bağlantısı gönderildi",
  },
  unlock: {
    title: "Hesap kilidini aç",
    confirm: "Hatalı girişlerden dolayı kilitlenen hesap hemen açılır.",
    done: "Hesap kilidi açıldı",
  },
  "reset-2fa": {
    title: "İki adımlı doğrulamayı sıfırla",
    confirm:
      "Kullanıcının doğrulama uygulaması bağı kaldırılır ve tüm cihazlarda oturumu kapanır. Sonraki girişte yeniden kurar. Kullanıcı başka kliniklerde de çalışıyorsa orada da geçerlidir.",
    done: "İki adımlı doğrulama sıfırlandı",
  },
  "revoke-sessions": {
    title: "Tüm oturumları kapat",
    confirm: "Kullanıcı tüm cihazlarda çıkış yapar ve yeniden giriş yapması gerekir.",
    done: "Oturumlar kapatıldı",
  },
  "make-owner": {
    title: "Klinik sahibi yap",
    confirm:
      "Bu kullanıcı klinik sahibi olur; mevcut sahip yönetici rolüne geçer. İşlem kliniğin kayıt izinde görünür.",
    done: "Klinik sahibi değiştirildi",
  },
}

export const ANNOUNCEMENT_LEVEL_LABELS: Record<AnnouncementLevel, string> = {
  info: "Bilgi",
  warning: "Önemli",
  maintenance: "Bakım",
}

export function usePlatformTags() {
  return useQuery({
    queryKey: ["platform", "tags"],
    queryFn: () => platformApi.get<string[]>("/platform/tags"),
  })
}

export const CLINIC_STATUS_LABELS: Record<ClinicStatus, string> = {
  trial: "Deneme",
  active: "Aktif",
  suspended: "Askıda",
  cancelled: "İptal",
}

export const CLINIC_STATUS_VARIANT: Record<
  ClinicStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  trial: "secondary",
  active: "default",
  suspended: "destructive",
  cancelled: "outline",
}

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  owner: "Platform sahibi",
  support: "Destek",
  billing: "Muhasebe",
}

export function relativeDays(iso: string | null): string {
  if (!iso) return "—"
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (d <= 0) return "Bugün"
  if (d === 1) return "Dün"
  return `${d} gün önce`
}

/** A support grant the clinic gave the platform team (K-007). */
export type PlatformGrant = {
  id: string
  clinicId: string
  clinicName: string
  scope: "read" | "write"
  reason: string | null
  expiresAt: string
}

export function useActiveGrants() {
  return useQuery({
    queryKey: ["platform", "grants"],
    queryFn: () => platformApi.get<PlatformGrant[]>("/platform/support/grants"),
  })
}

/** Time left until `iso`, in hours or minutes. */
export function timeLeft(iso: string): string {
  const min = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60_000))
  return min >= 120 ? `${Math.floor(min / 60)} saat kaldı` : `${min} dk kaldı`
}

/** "2026-10" → "Ekim 2026". */
export const monthName = (ym: string) =>
  new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" }).format(
    new Date(`${ym}-01T12:00:00`),
  )
