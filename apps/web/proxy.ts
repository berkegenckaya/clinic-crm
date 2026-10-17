import { NextResponse, type NextRequest } from "next/server"

/**
 * Optimistic check only: no session hint → straight to the login page instead
 * of rendering the panel shell first. Real authentication and authorization
 * happen in the API on every request.
 *
 * The readable `csrf` cookie lives as long as the refresh token, so it is
 * present even when the 15-minute access cookie has expired.
 */
export function proxy(request: NextRequest) {
  // The Super Admin panel has its own realm and cookie (`pcsrf`, K-007).
  const admin = request.nextUrl.pathname.startsWith("/admin")
  if (admin && request.nextUrl.pathname === "/admin/login") return NextResponse.next()
  if (!request.cookies.has(admin ? "pcsrf" : "csrf")) {
    const url = request.nextUrl.clone()
    url.pathname = admin ? "/admin/login" : "/login"
    url.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/assistant/:path*",
    "/appointments/:path*",
    "/patients/:path*",
    "/team/:path*",
    "/branches/:path*",
    "/settings/:path*",
    "/security/:path*",
    "/select-clinic",
    "/two-factor",
    "/admin",
    "/admin/:path*",
  ],
}
