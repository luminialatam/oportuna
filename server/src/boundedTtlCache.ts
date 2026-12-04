export type BoundedTtlCacheStats = {
  entries: number;
  estimatedBytes: number;
  maxBytes: number;
  maxEntryBytes: number;
};

type CacheEntry<V> = { value: V; expiresAt: number; estimatedBytes: number };

/** Estimates retained JS data without serializing or copying potentially large values. */
export function estimateRetainedBytes(value: unknown, stopAfter = Number.MAX_SAFE_INTEGER): number {
  const seen = new Set<object>();
  const stack: unknown[] = [value];
  let bytes = 0;
  while (stack.length && bytes <= stopAfter) {
    const current = stack.pop();
    if (typeof current === 'string') { bytes += current.length * 2 + 24; continue; }
    if (typeof current === 'number' || typeof current === 'boolean' || typeof current === 'bigint') { bytes += 16; continue; }
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) {
      bytes += 32 + current.length * 8;
      for (const child of current) stack.push(child);
      continue;
    }
    bytes += 48;
    for (const [key, child] of Object.entries(current)) {
      bytes += key.length * 2 + 8;
      stack.push(child);
    }
  }
  return bytes;
}

/** Insertion-ordered TTL cache with aggregate and per-entry estimated byte budgets. */
export class BoundedTtlCache<K, V> {
  private readonly entries = new Map<K, CacheEntry<V>>();
  private estimatedBytes = 0;

  constructor(
    readonly maxBytes: number,
    readonly maxEntryBytes: number,
    readonly maxEntries: number,
    private readonly ttlMs: number,
    private readonly estimate: (value: V, stopAfter: number) => number = estimateRetainedBytes,
  ) {
    if (![maxBytes, maxEntryBytes, maxEntries, ttlMs].every(Number.isFinite) || maxBytes < 1 || maxEntryBytes < 1 || maxEntries < 1 || ttlMs < 1 || maxEntryBytes > maxBytes) {
      throw new Error('La configuración del caché acotado no es válida.');
    }
  }

  get(key: K, now = Date.now()): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) { this.remove(key); return undefined; }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V, now = Date.now()): boolean {
    this.remove(key);
    const estimatedBytes = this.estimate(value, this.maxEntryBytes);
    if (estimatedBytes > this.maxEntryBytes) return false;
    this.expire(now);
    while (this.entries.size >= this.maxEntries || this.estimatedBytes + estimatedBytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value as K | undefined;
      if (oldestKey === undefined) break;
      this.remove(oldestKey);
    }
    this.entries.set(key, { value, expiresAt: now + this.ttlMs, estimatedBytes });
    this.estimatedBytes += estimatedBytes;
    return true;
  }

  clear(): void { this.entries.clear(); this.estimatedBytes = 0; }
  get size(): number { return this.entries.size; }
  stats(): BoundedTtlCacheStats { return { entries: this.entries.size, estimatedBytes: this.estimatedBytes, maxBytes: this.maxBytes, maxEntryBytes: this.maxEntryBytes }; }

  private expire(now: number): void {
    for (const [key, entry] of this.entries) if (entry.expiresAt <= now) this.remove(key);
  }
  private remove(key: K): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.estimatedBytes = Math.max(0, this.estimatedBytes - entry.estimatedBytes);
  }
}
