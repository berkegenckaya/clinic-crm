"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  InventoryCategory,
  InventoryItem,
  InventoryMovementKind,
  TreatmentMaterialLink,
} from "@clinic/contracts"
import { api } from "./api"

// Stok (K-031): response shapes come from @clinic/contracts.

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  consumable: "Sarf malzemesi",
  restorative: "Restoratif",
  endodontic: "Endodonti",
  implant: "İmplant",
  prosthetic: "Protez",
  medicine: "İlaç / anestezi",
  hygiene: "Hijyen / sterilizasyon",
  equipment: "Alet / ekipman",
  vaccine: "Aşı",
  other: "Diğer",
}

export const MOVEMENT_LABELS: Record<InventoryMovementKind, string> = {
  in: "Giriş",
  out: "Çıkış",
  count: "Sayım",
  use: "Tedavide kullanıldı",
}

export const UNIT_SUGGESTIONS = ["adet", "kutu", "paket", "şırınga", "ml", "gr", "kartuş", "rulo"]

export const INVENTORY_KEY = ["inventory"] as const

export function useInventory(includeInactive = false) {
  return useQuery({
    queryKey: [...INVENTORY_KEY, "items", includeInactive],
    queryFn: () =>
      api.get<InventoryItem[]>(`/inventory/items${includeInactive ? "?all=true" : ""}`),
  })
}

export function useMaterials() {
  return useQuery({
    queryKey: [...INVENTORY_KEY, "materials"],
    queryFn: () => api.get<TreatmentMaterialLink[]>("/inventory/materials"),
  })
}

/** Stock, movements, material links and the low-stock bell all change together. */
export function useRefreshInventory() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: INVENTORY_KEY })
    void queryClient.invalidateQueries({ queryKey: ["notifications"] })
  }
}

/** "1,5" or "1.5" → 1.5; null when not a number with up to two decimals. */
export function parseQuantity(text: string): number | null {
  const s = text.trim().replace(",", ".")
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return Number(s)
}

export const formatQuantity = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })
