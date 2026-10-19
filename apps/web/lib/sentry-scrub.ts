import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs"

/**
 * What the SDK may attach (it collects most of this by default): every
 * category that can carry patient data is off, same as the API (instrument.ts).
 */
export const DATA_COLLECTION = {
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
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** Path only, ids replaced: query strings can carry search terms (patient names). */
export function scrubUrl(url: string | undefined): string | undefined {
  return url?.split(/[?#]/)[0]?.replace(UUID, ":id")
}

/**
 * KVKK: the panel shows patient data everywhere, so a Sentry event keeps only
 * what is needed to find the bug — error type, stack, page path without ids
 * or query. No user, request headers/cookies or extra context. Error messages
 * survive only when they are our API codes (`PATIENT_NOT_FOUND`); any other
 * message may quote rendered text.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user
  delete event.extra
  if (event.request) event.request = { url: scrubUrl(event.request.url) }
  if (event.transaction) event.transaction = scrubUrl(event.transaction)
  for (const ex of event.exception?.values ?? []) {
    if (ex.value && !/^[A-Z_]+$/.test(ex.value)) ex.value = ex.type ?? "Error"
  }
  if (event.message && !/^[A-Z_]+$/.test(event.message)) event.message = "Message"
  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb).filter((b) => b !== null)
  return event
}

/** Navigation and request breadcrumbs only (path, method, status); no UI text or console. */
export function scrubBreadcrumb(b: Breadcrumb): Breadcrumb | null {
  if (b.category === "navigation")
    return {
      ...b,
      message: undefined,
      data: { from: scrubUrl(b.data?.from), to: scrubUrl(b.data?.to) },
    }
  if (b.category === "fetch" || b.category === "xhr")
    return {
      ...b,
      message: undefined,
      data: {
        method: b.data?.method,
        url: scrubUrl(b.data?.url),
        status_code: b.data?.status_code,
      },
    }
  return null
}
