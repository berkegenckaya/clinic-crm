"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import QRCode from "qrcode"
import { useEffect, useRef, useState } from "react"
import { TotpInput } from "@/components/totp-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { ME_KEY } from "@/hooks/use-me"
import { api, platformApi } from "@/lib/api"
import { PLATFORM_ME_KEY } from "@/lib/platform"
import { errorMessage } from "@/lib/errors"

type Setup = { uri: string; secret: string }

/**
 * QR code + manual key + code check. Calls onDone once TOTP is active.
 * `platform` enrols a Super Admin (separate realm, /admin).
 */
export function TotpEnrollment({ onDone, platform }: { onDone: () => void; platform?: boolean }) {
  const queryClient = useQueryClient()
  const [qr, setQr] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const client = platform ? platformApi : api
  const base = platform ? "/platform/auth" : "/auth"
  const setup = useMutation({ mutationFn: () => client.post<Setup>(`${base}/totp/setup`) })
  const { mutate, data } = setup

  // Once per mount: each setup call replaces the pending secret on the server,
  // so a second call (React dev double effects) could leave a QR code for an
  // outdated secret and every code would be rejected.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    mutate(undefined, {
      // QR is rendered locally: the secret never goes to a third-party service.
      onSuccess: async (s) => setQr(await QRCode.toDataURL(s.uri, { margin: 1, width: 192 })),
      onError: (e) => setError(errorMessage(e)),
    })
  }, [mutate])

  const verify = async (code: string) => {
    setError(null)
    try {
      await client.post(`${base}/totp/enable`, { code })
      // Drop the cached session (it says "2FA not done"); invalidate alone keeps
      // serving it to the next page while it refetches, which redirects back here.
      // invalidateQueries also skips inactive queries (the /two-factor page has no
      // useMe observer), so refetch explicitly before leaving.
      if (platform) queryClient.removeQueries({ queryKey: PLATFORM_ME_KEY })
      else await queryClient.refetchQueries({ queryKey: ME_KEY })
      onDone()
    } catch (e) {
      setError(errorMessage(e))
      throw e
    }
  }

  return (
    <div className="grid gap-5">
      <ol className="grid gap-1 text-sm text-muted-foreground">
        <li>
          1. Telefonunuza Google Authenticator, Microsoft Authenticator veya benzeri bir uygulama
          kurun.
        </li>
        <li>2. Uygulamada QR kodu okutun.</li>
        <li>3. Uygulamanın gösterdiği 6 haneli kodu girin.</li>
      </ol>
      <div className="flex flex-col items-center gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL generated in the browser
          <img
            src={qr}
            alt="İki adımlı doğrulama QR kodu"
            className="size-44 rounded-md bg-white p-1"
          />
        ) : (
          <Skeleton className="size-44" />
        )}
        <div className="grid gap-1 text-sm">
          <span className="text-muted-foreground">QR okutamıyorsanız bu anahtarı girin:</span>
          <code className="rounded bg-muted px-2 py-1 font-mono text-xs break-all">
            {data?.secret ?? "…"}
          </code>
        </div>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <TotpInput onComplete={verify} />
    </div>
  )
}
