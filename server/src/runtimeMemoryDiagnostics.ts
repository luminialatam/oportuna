import type { BoundedTtlCacheStats } from './boundedTtlCache.js';

type MemoryUsage = { rss: number; heapTotal: number; heapUsed: number; external: number; arrayBuffers?: number };

export function buildRuntimeMemoryDiagnostics(input: {
  memoryUsage: MemoryUsage;
  uptimeSeconds: number;
  processRole: string;
  matchCache: BoundedTtlCacheStats;
  sampledAt?: string;
}) {
  const safeBytes = (value: number) => Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
  return {
    sampledAt: input.sampledAt ?? new Date().toISOString(),
    processRole: input.processRole,
    uptimeSeconds: Math.max(0, Math.trunc(input.uptimeSeconds)),
    memoryBytes: {
      rss: safeBytes(input.memoryUsage.rss),
      heapTotal: safeBytes(input.memoryUsage.heapTotal),
      heapUsed: safeBytes(input.memoryUsage.heapUsed),
      external: safeBytes(input.memoryUsage.external),
      arrayBuffers: safeBytes(input.memoryUsage.arrayBuffers ?? 0),
    },
    caches: {
      companyMatches: {
        entries: input.matchCache.entries,
        estimatedBytes: input.matchCache.estimatedBytes,
        maxBytes: input.matchCache.maxBytes,
        maxEntryBytes: input.matchCache.maxEntryBytes,
      },
    },
  };
}
