"use client"

import { CalendarPlus, MoreHorizontal, Pencil, Trash2, Wallet } from "lucide-react"
import { useState } from "react"
import { BookAppointmentDialog } from "@/components/appointment-dialog"
import { PaymentDialog } from "@/components/finance/payment-dialogs"
import type { PickedPatient } from "@/components/patient-picker"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCan } from "@/hooks/use-me"

/**
 * Patient / animal card header (K-053): the daily actions up front, the rare
 * ones (exports, delete) behind "⋯".
 */
export function PatientActions({
  patient,
  name,
  accountName = name,
  onEdit,
  onDelete,
  menuItems,
}: {
  patient: PickedPatient
  /** Shown in the delete confirmation. */
  name: string
  /** Shown in the payment dialog (vet: animal + owner). */
  accountName?: string
  onEdit: () => void
  onDelete: () => void
  /** Extra "⋯" entries above Sil (e.g. PDF exports). */
  menuItems?: React.ReactNode
}) {
  const canBook = useCan("appointments.write")
  const canFinance = useCan("finance.collect")
  const canWrite = useCan("patients.write")
  const canDelete = useCan("patients.delete")
  const [dialog, setDialog] = useState<"book" | "pay" | "delete" | null>(null)
  const close = () => setDialog(null)

  return (
    <div className="flex flex-wrap gap-2">
      {canBook ? (
        <Button onClick={() => setDialog("book")}>
          <CalendarPlus /> Randevu ver
        </Button>
      ) : null}
      {canFinance ? (
        <Button variant="outline" onClick={() => setDialog("pay")}>
          <Wallet /> Tahsilat al
        </Button>
      ) : null}
      {canWrite ? (
        <Button variant="outline" onClick={onEdit} aria-label="Düzenle">
          {/* Icon only on phones, so the row fits on one line. */}
          <Pencil /> <span className="max-sm:hidden">Düzenle</span>
        </Button>
      ) : null}
      {menuItems || canDelete ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Diğer işlemler">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {menuItems}
            {menuItems && canDelete ? <DropdownMenuSeparator /> : null}
            {canDelete ? (
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                <Trash2 /> Sil
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {dialog === "book" ? <BookAppointmentDialog patient={patient} onClose={close} /> : null}
      <PaymentDialog
        patientId={patient.id}
        patientName={accountName}
        open={dialog === "pay"}
        onOpenChange={(o) => !o && close()}
      />
      <AlertDialog open={dialog === "delete"} onOpenChange={(o) => !o && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{name} silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Kayıt listelerden kaldırılır. Yasal saklama süresi boyunca arşivde tutulur ve bu süre
              sonunda kalıcı olarak silinir.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={onDelete}
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
