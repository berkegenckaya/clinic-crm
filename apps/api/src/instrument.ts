// Loaded with `node --import ./dist/instrument.js` before the app, so Sentry's
// OpenTelemetry instrumentation can patch http/pg/ioredis (ESM requirement).
// Disabled unless SENTRY_DSN is an https URL (unset locally; "disabled" in SSM).
import * as Sentry from "@sentry/nestjs"
import { scrubEvent } from "./common/sentry-scrub.js"

if (process.env.SENTRY_DSN?.startsWith("https://")) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.KAMAL_VERSION,
    // KVKK: the SDK collects all of this by default (user, cookies, headers,
    // bodies, query strings, DB parameters, local variables in stack frames).
    // Every category that can carry patient data is switched off explicitly;
    // scrubEvent below is a second layer.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
    },
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
    // v11 streams spans by default, which skips beforeSendTransaction (scrubEvent).
    traceLifecycle: "static",
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    beforeBreadcrumb: (b) => (b.category === "console" ? null : b),
  })
}
