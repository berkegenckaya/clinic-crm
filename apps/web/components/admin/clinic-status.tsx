import type { ClinicStatus } from "@clinic/contracts"
import { Badge } from "@/components/ui/badge"
import { CLINIC_STATUS_LABELS, CLINIC_STATUS_VARIANT } from "@/lib/platform"

export function ClinicStatusBadge({ status }: { status: ClinicStatus }) {
  return <Badge variant={CLINIC_STATUS_VARIANT[status]}>{CLINIC_STATUS_LABELS[status]}</Badge>
}
