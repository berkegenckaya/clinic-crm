import { Inject, Injectable } from "@nestjs/common"
import type { FastifyReply } from "fastify"
import { jwtVerify, SignJWT } from "jose"
import { randomToken } from "../common/crypto.js"
import { ENV, type Env } from "../config/env.js"

export const ACCESS_TTL_SECONDS = 15 * 60
export const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60
export const PLATFORM_REFRESH_TTL_SECONDS = 12 * 60 * 60
const MFA_CHALLENGE_TTL_SECONDS = 5 * 60

export type UserAccessClaims = {
  typ: "user"
  sub: string
  sid: string
  cid?: string
  mid?: string
  mfa: boolean
}
export type PlatformAccessClaims = { typ: "platform"; sub: string; sid: string; mfa: boolean }
export type MfaChallengeClaims = { typ: "mfa"; sub: string; realm: "user" | "platform" }
type Claims = UserAccessClaims | PlatformAccessClaims | MfaChallengeClaims

/**
 * Cookie layout. Clinic and platform realms never share a cookie, so a clinic
 * session can never be presented to the platform API or vice versa.
 */
export const COOKIES = {
  user: { access: "at", refresh: "rt", csrf: "csrf", refreshPath: "/api/v1/auth" },
  platform: {
    access: "pat",
    refresh: "prt",
    csrf: "pcsrf",
    refreshPath: "/api/v1/platform/auth",
  },
} as const
export type Realm = keyof typeof COOKIES

@Injectable()
export class TokensService {
  private readonly key: Uint8Array

  constructor(@Inject(ENV) private readonly env: Env) {
    this.key = Buffer.from(env.JWT_SECRET, "base64")
  }

  signAccess(claims: UserAccessClaims | PlatformAccessClaims): Promise<string> {
    return this.sign(claims, ACCESS_TTL_SECONDS)
  }

  signMfaChallenge(claims: Omit<MfaChallengeClaims, "typ">): Promise<string> {
    return this.sign({ typ: "mfa", ...claims }, MFA_CHALLENGE_TTL_SECONDS)
  }

  async verify<T extends Claims["typ"]>(
    token: string,
    typ: T,
  ): Promise<Extract<Claims, { typ: T }> | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ["HS256"] })
      return payload.typ === typ ? (payload as unknown as Extract<Claims, { typ: T }>) : null
    } catch {
      return null
    }
  }

  setSessionCookies(reply: FastifyReply, realm: Realm, access: string, refresh: string): void {
    const c = COOKIES[realm]
    const base = { httpOnly: true, secure: this.env.COOKIE_SECURE, sameSite: "lax" as const }
    reply.setCookie(c.access, access, { ...base, path: "/", maxAge: ACCESS_TTL_SECONDS })
    reply.setCookie(c.refresh, refresh, {
      ...base,
      // Only sent to the refresh/logout endpoints, never with ordinary requests.
      path: c.refreshPath,
      maxAge: realm === "user" ? REFRESH_TTL_SECONDS : PLATFORM_REFRESH_TTL_SECONDS,
    })
    // Double-submit CSRF token: readable by the web app, echoed in x-csrf-token.
    // Same lifetime as the refresh token, so the web app's proxy can also use
    // its presence as the "has a session" hint after a browser restart.
    reply.setCookie(c.csrf, randomToken(18), {
      httpOnly: false,
      secure: this.env.COOKIE_SECURE,
      sameSite: "lax",
      path: "/",
      maxAge: realm === "user" ? REFRESH_TTL_SECONDS : PLATFORM_REFRESH_TTL_SECONDS,
    })
  }

  setAccessCookie(reply: FastifyReply, realm: Realm, access: string): void {
    reply.setCookie(COOKIES[realm].access, access, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: "lax",
      path: "/",
      maxAge: ACCESS_TTL_SECONDS,
    })
  }

  clearSessionCookies(reply: FastifyReply, realm: Realm): void {
    const c = COOKIES[realm]
    reply.clearCookie(c.access, { path: "/" })
    reply.clearCookie(c.refresh, { path: c.refreshPath })
    reply.clearCookie(c.csrf, { path: "/" })
  }

  private sign(claims: Claims, ttlSeconds: number): Promise<string> {
    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(this.key)
  }
}
