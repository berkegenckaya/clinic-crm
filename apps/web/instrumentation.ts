// Server-side error reporting for the Next.js server (rendering, proxy.ts).
// Disabled unless SENTRY_DSN is an https URL, like the API (instrument.ts).
import * as Sentry from "@sentry/nextjs"
import { DATA_COLLECTION, scrubEvent } from "@/lib/sentry-scrub"

export function register() {
  const dsn = process.env.SENTRY_DSN
  if (!dsn?.startsWith("https://")) return
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.KAMAL_VERSION,
    dataCollection: DATA_COLLECTION,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: (b) =>
      b.category === "console" ? null : { ...b, message: undefined, data: undefined },
  })
}

export const onRequestError = Sentry.captureRequestError
