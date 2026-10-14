/** Tiny in-process TTL cache for hot per-request lookups (single API instance). */
export class TtlCache<V> {
  private readonly map = new Map<string, { at: number; value: V }>()

  constructor(
    private readonly ttlMs: number,
    private readonly max = 10_000,
  ) {}

  async getOrLoad(key: string, load: () => Promise<V>): Promise<V> {
    const hit = this.map.get(key)
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value
    const value = await load()
    if (this.map.size >= this.max) this.map.clear()
    this.map.set(key, { at: Date.now(), value })
    return value
  }

  delete(key: string): void {
    this.map.delete(key)
  }

  deleteWhere(predicate: (key: string) => boolean): void {
    for (const key of this.map.keys()) if (predicate(key)) this.map.delete(key)
  }
}
