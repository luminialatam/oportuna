export function officialDetailEnvelope<T extends Record<string, unknown>>(listing: T, retrievedAt = new Date()) {
  return {
    source: 'mercadopublico' as const,
    sourceRetrievedAt: retrievedAt.toISOString(),
    listing,
  };
}
