"use client"

import { Download, Plus } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { usePeriod } from "@/components/finance/period-picker"
import { ItemDialog } from "@/components/inventory/inventory-dialogs"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { INVENTORY_CATEGORY_LABELS, MOVEMENT_LABELS, useInventory } from "@/lib/inventory"
import { ItemsTab } from "./items-tab"
import { MaterialsTab } from "./materials-tab"
import { MovementsTab, useMovements, when } from "./movements-tab"

const TABS = { items: "Malzemeler", movements: "Hareketler", materials: "Tedavi malzemeleri" }
type Tab = keyof typeof TABS

/** Stok (K-031): materials, their ledger and which treatments use them. */
export function Inventory() {
  const canRead = useCan("inventory.read")
  const canWrite = useCan("inventory.write")
  const seesMoney = useCan("finance.read")
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const tab = (Object.keys(TABS) as Tab[]).find((t) => t === search.get("tab")) ?? "items"
  const lowOnly = search.get("filter") === "low"
  const [showInactive, setShowInactive] = useState(false)
  const [creating, setCreating] = useState(false)
  const items = useInventory(showInactive)
  const period = usePeriod("this_month")
  const moves = useMovements(period.range)

  const go = (params: Record<string, string | null>) => {
    const next = new URLSearchParams(search)
    for (const [k, v] of Object.entries(params)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    router.replace(`${pathname}?${next}`, { scroll: false })
  }

  if (!canRead) return <PageHeader title="Stok" description="Bu sayfa için stok yetkisi gerekir." />

  const exportList = () => {
    if (tab === "movements") {
      const rows = moves.data ?? []
      return exportCsv(
        "inventory",
        "stok-hareketleri",
        ["Tarih", "Malzeme", "Şube", "Tür", "Miktar", "Birim", "Açıklama", "Kim"],
        rows.map((m) => [
          when(m.createdAt),
          m.itemName,
          m.branchName,
          MOVEMENT_LABELS[m.kind],
          m.quantity,
          m.unit,
          [m.treatmentName, m.note].filter(Boolean).join(" · "),
          m.memberName,
        ]),
      )
    }
    const rows = items.data ?? []
    return exportCsv(
      "inventory",
      "stok",
      [
        "Malzeme",
        "Kategori",
        "Kod",
        "Stok",
        "Birim",
        "Kritik seviye",
        ...(seesMoney ? ["Birim maliyet"] : []),
        "Tedarikçi",
      ],
      rows.map((i) => [
        i.name,
        INVENTORY_CATEGORY_LABELS[i.category],
        i.code,
        i.stock,
        i.unit,
        i.minStock,
        ...(seesMoney ? [i.unitCost === null ? null : csvMoney(i.unitCost)] : []),
        i.supplier,
      ]),
    )
  }

  return (
    <>
      <PageHeader
        title="Stok"
        description="Malzemeler, giriş-çıkış hareketleri ve tedavide kullanılan malzemeler."
        actions={
          <>
            <Button
              variant="outline"
              disabled={tab === "materials"}
              onClick={() => exportList().catch((e) => toast.error(errorMessage(e)))}
            >
              <Download /> Excel&apos;e aktar
            </Button>
            {canWrite ? (
              <Button onClick={() => setCreating(true)}>
                <Plus /> Yeni malzeme
              </Button>
            ) : null}
          </>
        }
      />
      <Tabs value={tab} onValueChange={(t) => go({ tab: t })}>
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            {(Object.keys(TABS) as Tab[]).map((t) => (
              <TabsTrigger key={t} value={t}>
                {TABS[t]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="items" className="mt-4">
          <ItemsTab
            items={items.data}
            lowOnly={lowOnly}
            setLowOnly={(v) => go({ filter: v ? "low" : null })}
            showInactive={showInactive}
            setShowInactive={setShowInactive}
          />
        </TabsContent>
        <TabsContent value="movements" className="mt-4">
          <MovementsTab period={period} />
        </TabsContent>
        <TabsContent value="materials" className="mt-4">
          <MaterialsTab items={items.data} />
        </TabsContent>
      </Tabs>
      {creating ? <ItemDialog item={null} open onOpenChange={() => setCreating(false)} /> : null}
    </>
  )
}
