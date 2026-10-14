"use client"

import { REGEXP_ONLY_DIGITS } from "input-otp"
import { useState } from "react"
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@/components/ui/input-otp"
import { Spinner } from "@/components/ui/spinner"

/** 6-digit TOTP entry that submits itself when complete; clears on failure. */
export function TotpInput({
  onComplete,
  autoFocus,
}: {
  onComplete: (code: string) => Promise<unknown>
  autoFocus?: boolean
}) {
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (code: string) => {
    setBusy(true)
    try {
      await onComplete(code)
    } catch {
      setValue("")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      <InputOTP
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        value={value}
        onChange={setValue}
        onComplete={submit}
        disabled={busy}
        autoFocus={autoFocus}
        aria-label="Doğrulama kodu"
      >
        <InputOTPGroup>
          <InputOTPSlot index={0} />
          <InputOTPSlot index={1} />
          <InputOTPSlot index={2} />
        </InputOTPGroup>
        <InputOTPSeparator />
        <InputOTPGroup>
          <InputOTPSlot index={3} />
          <InputOTPSlot index={4} />
          <InputOTPSlot index={5} />
        </InputOTPGroup>
      </InputOTP>
      {busy ? <Spinner /> : null}
    </div>
  )
}
