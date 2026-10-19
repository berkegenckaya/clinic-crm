// Browser error reporting (Sentry). Off unless the image was built with
// NEXT_PUBLIC_SENTRY_DSN (a public value, baked in at build time).
import * as Sentry from "@sentry/nextjs"
import { DATA_COLLECTION, scrubBreadcrumb, scrubEvent } from "@/lib/sentry-scrub"

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
if (dsn?.startsWith("https://")) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? "production",
    // KVKK: no IP, cookies or user; no session replay; errors only.
    dataCollection: DATA_COLLECTION,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
