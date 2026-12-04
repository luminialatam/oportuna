// Browser timers are signed 32-bit delays; larger values can fire immediately.
const MAX_TIMEOUT_DELAY_MS = 2_147_000_000;
const MIN_TIMEOUT_DELAY_MS = 1_000;

export function subscriptionRefreshDelay(expirationMs: number, nowMs = Date.now()): number | null {
  if (!Number.isFinite(expirationMs)) return null;
  const remaining = expirationMs - nowMs + MIN_TIMEOUT_DELAY_MS;
  return Math.max(MIN_TIMEOUT_DELAY_MS, Math.min(MAX_TIMEOUT_DELAY_MS, remaining));
}
