/**
 * Browser client for the Clinic CRM API (same origin, /api/v1).
 * Session cookies are httpOnly; the CSRF token is the readable `csrf` cookie
 * echoed in `x-csrf-token` on every state-changing request (API K-004).
 * An expired access token is refreshed once, transparently.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues?: { path: string; message: string }[],
    /** Full error body, for codes that carry details (APPOINTMENT_OVERLAP). */
    readonly body?: Record<string, unknown>,
  ) {
    super(code)
  }
}

const BASE = "/api/v1"
const NO_REFRESH = ["/auth/login", "/auth/login/totp", "/auth/refresh", "/auth/signup"]

export function cookie(name: string): string | undefined {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return m ? decodeURIComponent(m[1]!) : undefined
}

// Concurrent 401s share one refresh request.
let refreshing: Promise<boolean> | null = null
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: "POST" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0))
  return refreshing
}

async function request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers["content-type"] = "application/json"
  const csrf = cookie("csrf")
  if (method !== "GET" && csrf) headers["x-csrf-token"] = csrf

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  if (res.status === 401 && retry && !NO_REFRESH.includes(path) && (await refreshSession())) {
    return request<T>(method, path, body, false)
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      code?: string
      issues?: ApiError["issues"]
    }
    throw new ApiError(res.status, data.code ?? `HTTP_${res.status}`, data.issues, data)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
}

/** Query string from an object, skipping empty values. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const s = new URLSearchParams()
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== "") s.set(k, String(v))
  const out = s.toString()
  return out ? `?${out}` : ""
}
