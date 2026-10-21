import { NextResponse, type NextRequest } from "next/server"
import { verticalForHost } from "@/lib/vertical"

/** Pages that need a session hint; the rest (login, signup, print …) render as is. */
const SESSION_PATHS = [
  "/dashboard",
  "/assistant",
  "/appointments",
  "/patients",
  "/clients",
  "/team",
  "/branches",
  "/settings",
  "/security",
  "/select-clinic",
  "/two-factor",
  "/admin",
]

const underPath = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`)

/**
 * 1. Optimistic session check: no session hint → straight to the login page
 *    instead of rendering the panel shell first. Real authentication and
 *    authorization happen in the API on every request. The readable `csrf`
 *    cookie lives as long as the refresh token, so it is present even when the
 *    15-minute access cookie has expired.
 * 2. Every page is rewritten to /<vertical>/… by host (K-044): the root layout
 *    takes the brand from that segment, so pages stay prerendered.
 */
export function proxy(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_SHOWCASE === "1") return showcase(request)
  const { pathname } = request.nextUrl
  const host = request.headers.get("host")
  // admin.<domain> serves the same app (K-033); its root opens the Super Admin panel.
  const adminHost = process.env.ADMIN_HOST
  if (pathname === "/" && adminHost && host === adminHost) {
    // kamal-proxy forwards the scheme (https in AWS, http in the local rehearsal).
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https"
    return NextResponse.redirect(`${proto}://${adminHost}/admin`)
  }
  if (SESSION_PATHS.some((p) => underPath(pathname, p))) {
    // The Super Admin panel has its own realm and cookie (`pcsrf`, K-007).
    const admin = underPath(pathname, "/admin")
    if (!(admin && pathname === "/admin/login") && !request.cookies.has(admin ? "pcsrf" : "csrf")) {
      const url = request.nextUrl.clone()
      url.pathname = admin ? "/admin/login" : "/login"
      url.search = `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`
      return NextResponse.redirect(url)
    }
  }
  const url = request.nextUrl.clone()
  url.pathname = `/${verticalForHost(host)}${pathname === "/" ? "" : pathname}`
  return NextResponse.rewrite(url)
}

/**
 * Showcase build (K-047): no sign-in pages and no Super Admin; the vertical
 * follows the host as usual (a second host set as VET_HOST shows the vet panel).
 */
const SHOWCASE_CLOSED = ["/admin", "/login", "/signup", "/two-factor", "/select-clinic", "/invite"]

function showcase(request: NextRequest) {
  const { pathname } = request.nextUrl
  const url = request.nextUrl.clone()
  if (pathname === "/" || SHOWCASE_CLOSED.some((p) => underPath(pathname, p))) {
    url.pathname = "/dashboard"
    url.search = ""
    return NextResponse.redirect(url)
  }
  url.pathname = `/${verticalForHost(request.headers.get("host"))}${pathname}`
  return NextResponse.rewrite(url)
}

export const config = {
  // Pages only: not the API rewrite, Next assets, the health check or files.
  matcher: ["/((?!api/|_next/|up$|.*\\.[a-z0-9]+$).*)"],
}
