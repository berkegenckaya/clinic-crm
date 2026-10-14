import { Injectable } from "@nestjs/common"
import { and, eq, isNull } from "drizzle-orm"
import { platformSessions, sessions } from "@clinic/db"
import { anonymous } from "../common/actor.js"
import { randomToken, sha256 } from "../common/crypto.js"
import { TtlCache } from "../common/ttl-cache.js"
import { DbService, type Tx } from "../db/db.service.js"
import { PLATFORM_REFRESH_TTL_SECONDS, REFRESH_TTL_SECONDS, type Realm } from "./tokens.service.js"

/** Concurrent refreshes from two tabs within this window are not treated as theft. */
const ROTATION_GRACE_MS = 10_000

export type ClientMeta = { ip: string | null; userAgent: string | null }

/** State that belongs to a login and survives refresh-token rotation. */
export type SessionState = { mfaVerified: boolean; activeClinicId: string | null }

export type RotateResult =
  | { status: "ok"; sessionId: string; ownerId: string; refreshToken: string; state: SessionState }
  | { status: "invalid" }
  | { status: "reused" }

type Row = {
  id: string
  ownerId: string
  familyId: string
  expiresAt: Date
  revokedAt: Date | null
  revokedReason: string | null
  state: SessionState
}

/**
 * Refresh-token sessions for both realms. Each refresh creates a new row in the
 * same family and marks the old one rotated; presenting a rotated token again
 * means it was copied, so the whole family is revoked. Session tables hold no
 * clinic data and are not under RLS.
 */
@Injectable()
export class SessionsService {
  /**
   * Per-request "is this session still valid" answers. Every revocation on this
   * instance evicts it, so logout and password reset are immediate here; a
   * second API instance would see them within the TTL (docs/BACKLOG.md).
   */
  private readonly activeCache = new TtlCache<boolean>(30_000)

  constructor(private readonly db: DbService) {}

  async create(
    realm: Realm,
    ownerId: string,
    meta: ClientMeta,
    state: SessionState,
    familyId?: string,
  ): Promise<{ sessionId: string; refreshToken: string }> {
    const refreshToken = randomToken()
    const ttl = realm === "user" ? REFRESH_TTL_SECONDS : PLATFORM_REFRESH_TTL_SECONDS
    const common = {
      familyId: familyId ?? crypto.randomUUID(),
      refreshTokenHash: sha256(refreshToken),
      mfaVerified: state.mfaVerified,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      ip: meta.ip,
      expiresAt: new Date(Date.now() + ttl * 1000),
    }
    const [row] = await this.db.tx(anonymous(meta.ip), (tx) =>
      realm === "user"
        ? tx
            .insert(sessions)
            .values({ ...common, userId: ownerId, activeClinicId: state.activeClinicId })
            .returning({ id: sessions.id })
        : tx
            .insert(platformSessions)
            .values({ ...common, platformAdminId: ownerId })
            .returning({ id: platformSessions.id }),
    )
    return { sessionId: row!.id, refreshToken }
  }

  async rotate(realm: Realm, refreshToken: string, meta: ClientMeta): Promise<RotateResult> {
    const found = await this.db.tx(anonymous(meta.ip), (tx) =>
      this.find(tx, realm, "hash", sha256(refreshToken)),
    )
    if (!found || found.expiresAt.getTime() < Date.now()) return { status: "invalid" }

    if (found.revokedAt) {
      if (found.revokedReason !== "rotated") return { status: "invalid" }
      if (Date.now() - found.revokedAt.getTime() < ROTATION_GRACE_MS) return { status: "invalid" }
      await this.revokeFamily(realm, found.familyId, "reuse_detected")
      return { status: "reused" }
    }

    await this.revoke(realm, found.id, "rotated")
    const next = await this.create(realm, found.ownerId, meta, found.state, found.familyId)
    return { status: "ok", ownerId: found.ownerId, state: found.state, ...next }
  }

  /** False after logout, theft detection or a password reset. */
  isActive(realm: Realm, sessionId: string): Promise<boolean> {
    return this.activeCache.getOrLoad(`${realm}:${sessionId}`, async () => {
      const s = await this.db.tx(anonymous(), (tx) => this.find(tx, realm, "id", sessionId))
      // A rotated session's access token stays valid until it expires.
      return !!s && (s.revokedReason === null || s.revokedReason === "rotated")
    })
  }

  async updateState(realm: Realm, sessionId: string, patch: Partial<SessionState>): Promise<void> {
    await this.db.tx(anonymous(), async (tx) => {
      if (realm === "user") await tx.update(sessions).set(patch).where(eq(sessions.id, sessionId))
      else if (patch.mfaVerified !== undefined)
        await tx
          .update(platformSessions)
          .set({ mfaVerified: patch.mfaVerified })
          .where(eq(platformSessions.id, sessionId))
    })
  }

  async revoke(realm: Realm, sessionId: string, reason: string): Promise<void> {
    const t = realm === "user" ? sessions : platformSessions
    await this.db.tx(anonymous(), (tx) =>
      tx
        .update(t)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(and(eq(t.id, sessionId), isNull(t.revokedAt))),
    )
    this.activeCache.delete(`${realm}:${sessionId}`)
  }

  /** Ends a whole login (every rotation) — logout and theft detection. */
  async revokeFamily(realm: Realm, familyId: string, reason: string): Promise<void> {
    const t = realm === "user" ? sessions : platformSessions
    await this.db.tx(anonymous(), (tx) =>
      tx
        .update(t)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(and(eq(t.familyId, familyId), isNull(t.revokedAt))),
    )
    // Family members are not indexed in the cache; revocations are rare, clear the realm.
    this.activeCache.deleteWhere((key) => key.startsWith(`${realm}:`))
  }

  async revokeBySessionFamily(realm: Realm, sessionId: string, reason: string): Promise<void> {
    const s = await this.db.tx(anonymous(), (tx) => this.find(tx, realm, "id", sessionId))
    if (s) await this.revokeFamily(realm, s.familyId, reason)
  }

  /** Password reset / lock: every device must log in again. */
  async revokeAllForUser(userId: string, reason: string): Promise<void> {
    await this.db.tx(anonymous(), (tx) =>
      tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt))),
    )
    this.activeCache.deleteWhere((key) => key.startsWith("user:"))
  }

  private async find(tx: Tx, realm: Realm, by: "id" | "hash", value: string): Promise<Row | null> {
    if (realm === "user") {
      const [s] = await tx
        .select()
        .from(sessions)
        .where(by === "id" ? eq(sessions.id, value) : eq(sessions.refreshTokenHash, value))
      return s
        ? {
            ...s,
            ownerId: s.userId,
            state: { mfaVerified: s.mfaVerified, activeClinicId: s.activeClinicId },
          }
        : null
    }
    const [s] = await tx
      .select()
      .from(platformSessions)
      .where(
        by === "id" ? eq(platformSessions.id, value) : eq(platformSessions.refreshTokenHash, value),
      )
    return s
      ? {
          ...s,
          ownerId: s.platformAdminId,
          state: { mfaVerified: s.mfaVerified, activeClinicId: null },
        }
      : null
  }
}
