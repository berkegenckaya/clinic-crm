"use client"

import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import type { PlatformAuditQuery, PlatformClinicRow } from "@clinic/contracts"
import { AuditTrail } from "@/components/admin/audit-trail"
import { PageHeader } from "@/components/page-header"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { platformApi } from "@/lib/api"

type Who = "all" | "platform" | "user"

export function AuditPage() {
  const [who, setWho] = useState<Who>("platform")
  const [clinicId, setClinicId] = useState<string>("all")
  const clinics = useQuery({
    queryKey: ["platform", "clinics"],
    queryFn: () => platformApi.get<PlatformClinicRow[]>("/platform/clinics"),
  })
  const filters: Pick<PlatformAuditQuery, "clinicId" | "actorType" | "platformOnly"> = {
    clinicId: clinicId === "all" ? undefined : clinicId,
    platformOnly: who === "platform" || undefined,
    actorType: who === "user" ? "user" : undefined,
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Kayıt izi"
        description="Platform ekibinin işlemleri (askıya alma, deneme, destek erişimi) ve kliniklerdeki işlemler. Kayıtlarda hasta bilgisi yoktur."
      />
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={who}
          onValueChange={(v) => v && setWho(v as Who)}
        >
          <ToggleGroupItem value="platform">Platform işlemleri</ToggleGroupItem>
          <ToggleGroupItem value="user">Klinik işlemleri</ToggleGroupItem>
          <ToggleGroupItem value="all">Tümü</ToggleGroupItem>
        </ToggleGroup>
        <Select value={clinicId} onValueChange={setClinicId}>
          <SelectTrigger className="w-56" aria-label="Klinik">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm klinikler</SelectItem>
            {clinics.data?.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <AuditTrail filters={filters} />
    </div>
  )
}
