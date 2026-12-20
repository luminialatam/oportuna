/** Keep undated matches visible in the app without sending unverified-date email alerts. */
export function proactivePublicationPolicy(value: unknown, cutoff: Date | null) {
  const published = value instanceof Date ? value : new Date(String(value ?? ''));
  if (!Number.isFinite(published.getTime())) return { store: true, notify: false, missingDate: true };
  const boundary = cutoff ? Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth(), cutoff.getUTCDate()) : null;
  const inWindow = boundary === null || published.getTime() >= boundary;
  return { store: inWindow, notify: inWindow, missingDate: false };
}
