import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common"
import type { Redis } from "ioredis"
import type { RealtimeEvent } from "@clinic/contracts"
import { ValkeyService } from "../valkey/valkey.service.js"

type Listener = (event: RealtimeEvent) => void

const PREFIX = "rt:clinic:"

/**
 * Clinic-wide change notices for open browser tabs (SSE). Events say only
 * *what* changed (never patient data); clients refetch through the normal,
 * permission-checked endpoints. Valkey pub/sub fans out across API instances;
 * without Valkey the event still reaches this instance's listeners.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly log = new Logger(RealtimeService.name)
  private readonly listeners = new Map<string, Set<Listener>>()
  private sub: Redis | null = null

  constructor(private readonly valkey: ValkeyService) {}

  /** Call after the transaction committed. Never throws. */
  publish(clinicId: string, event: RealtimeEvent): void {
    const pub = this.valkey.client
    const local = () => this.emit(clinicId, event)
    if (pub.status !== "ready") {
      local()
      if (pub.status === "wait") pub.connect().catch(() => undefined)
      return
    }
    pub.publish(PREFIX + clinicId, JSON.stringify(event)).catch(local)
  }

  subscribe(clinicId: string, listener: Listener): () => void {
    this.ensureSubscriber()
    let set = this.listeners.get(clinicId)
    if (!set) this.listeners.set(clinicId, (set = new Set()))
    set.add(listener)
    return () => {
      set.delete(listener)
      if (!set.size) this.listeners.delete(clinicId)
    }
  }

  listenerCount(): number {
    let n = 0
    for (const s of this.listeners.values()) n += s.size
    return n
  }

  private emit(clinicId: string, event: RealtimeEvent) {
    for (const l of this.listeners.get(clinicId) ?? []) {
      try {
        l(event)
      } catch {
        // A broken connection must not stop the others.
      }
    }
  }

  private ensureSubscriber() {
    if (this.sub) return
    const sub = this.valkey.client.duplicate({ lazyConnect: true, enableOfflineQueue: true })
    this.sub = sub
    sub.on("error", () => undefined)
    sub.on("pmessage", (_pattern: string, channel: string, message: string) => {
      try {
        this.emit(channel.slice(PREFIX.length), JSON.parse(message) as RealtimeEvent)
      } catch {
        // Ignore malformed messages.
      }
    })
    sub
      .connect()
      .then(() => sub.psubscribe(`${PREFIX}*`))
      .catch(() => this.log.warn("realtime subscriber unavailable; local events only"))
  }

  onModuleDestroy(): void {
    this.sub?.disconnect()
  }
}
