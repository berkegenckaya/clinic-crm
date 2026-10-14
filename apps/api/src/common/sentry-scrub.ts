import type { Event } from "@sentry/nestjs"

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/**
 * Removes everything that could carry personal or health data from a Sentry
 * event: request body, query string, cookies, headers (except user agent),
 * user, ids in URLs and SQL parameters in breadcrumbs/spans. Error messages
 * are kept only for our own HttpException codes; anything else is replaced by
 * the error class, because database errors embed query parameters.
 */
export function scrubEvent<T extends Event>(event: T): T {
  delete event.user
  delete event.extra
  if (event.request) {
    const ua = event.request.headers?.["user-agent"]
    event.request = {
      method: event.request.method,
      url: event.request.url?.split("?")[0]?.replace(UUID, ":id"),
      headers: ua ? { "user-agent": ua } : {},
    }
  }
  if (event.transaction) event.transaction = event.transaction.replace(UUID, ":id")
  for (const ex of event.exception?.values ?? []) {
    if (ex.value && !/^[A-Z_]+$/.test(ex.value)) ex.value = ex.type ?? "Error"
  }
  event.breadcrumbs = event.breadcrumbs?.map((b) => ({ ...b, message: undefined, data: undefined }))
  for (const span of event.spans ?? []) {
    if (span.data) {
      delete span.data["db.statement"]
      delete span.data["db.query.text"]
      delete span.data["url.query"]
    }
    if (span.description) span.description = span.description.replace(UUID, ":id")
  }
  return event
}
