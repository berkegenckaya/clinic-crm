import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common"
import { Redis } from "ioredis"
import { ENV, type Env } from "../config/env.js"

/** Valkey (Redis-compatible) connection; queues (BullMQ) build on it in F3. */
@Injectable()
export class ValkeyService implements OnModuleDestroy {
  readonly client: Redis

  constructor(@Inject(ENV) env: Env) {
    this.client = new Redis(env.VALKEY_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    })
    this.client.on("error", () => {
      // Reported through /ready; avoid an unhandled error event crashing the process.
    })
  }

  async ping(): Promise<void> {
    if (this.client.status === "wait") await this.client.connect()
    await this.client.ping()
  }

  async onModuleDestroy(): Promise<void> {
    this.client.disconnect()
  }
}
