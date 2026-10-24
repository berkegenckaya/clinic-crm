"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PatientForm, type PatientFormValues } from "@/components/patient-form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import type { Patient } from "@/lib/types"

export function NewPatientDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: (values: PatientFormValues) => api.post<Patient>("/patients", values),
    onSuccess: (p) => {
      queryClient.invalidateQueries({ queryKey: ["patients"] })
      toast.success(`${p.firstName} ${p.lastName} kaydedildi · Dosya #${p.fileNo}`)
      router.push(`/patients/${p.id}`)
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Yeni hasta</DialogTitle>
          <DialogDescription>
            Ad ve soyad yeter; diğer bilgileri şimdi ya da sonra ekleyebilirsiniz.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <PatientForm
            compact
            submitLabel="Kaydet"
            onCancel={() => onOpenChange(false)}
            onSubmit={async (values) => {
              try {
                await create.mutateAsync(values)
              } catch (e) {
                toast.error(errorMessage(e))
              }
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
