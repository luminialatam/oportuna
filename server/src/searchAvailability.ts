/** Keep free-text results focused on current opportunities by default.
 * Exact-code lookups and explicit searches for non-published states can still
 * retrieve historical notices for verification.
 */
export function defaultOpenListingClause(states: number[], exactCode: string | null): string | null {
  if (exactCode || states.some((state) => state !== 5)) return null;
  return "(l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP()))";
}

export async function activeSearchCoverage(db: { query: (sql: string, values?: unknown[]) => Promise<any> }) {
  const [rows] = await db.query(
    `SELECT
       COUNT(*) activeListings,
       SUM(e.estado IN ('completed','empty') AND e.updated_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)) detailsCurrent,
       SUM(e.estado='completed' AND e.total_partidas>0 AND e.updated_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)) withItems,
       SUM(e.estado='pending' OR e.estado='running' OR e.codigo_externo IS NULL) pending,
       SUM(e.estado='failed') failed,
       MAX(e.updated_at) lastDetailSync,
       (SELECT MAX(finished_at) FROM sync_runs WHERE estado='completada' AND source IN ('daily','active_refresh')) lastListingSync
     FROM licitaciones l LEFT JOIN licitacion_enrichment e ON e.codigo_externo=l.codigo_externo
     WHERE l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP())`,
  );
  const row = rows[0] ?? {};
  const activeListings = Number(row.activeListings) || 0;
  const detailsCurrent = Number(row.detailsCurrent) || 0;
  const lastListingSync = row.lastListingSync ?? null;
  const syncAt = lastListingSync instanceof Date ? lastListingSync.getTime() : lastListingSync ? Date.parse(`${String(lastListingSync).replace(' ', 'T')}${String(lastListingSync).endsWith('Z') ? '' : 'Z'}`) : Number.NaN;
  const listingSyncStale = !Number.isFinite(syncAt) || Date.now() - syncAt > 90 * 60_000;
  return {
    activeListings,
    detailsCurrent,
    detailsMissing: Math.max(0, activeListings - detailsCurrent),
    withItems: Number(row.withItems) || 0,
    pending: Number(row.pending) || 0,
    failed: Number(row.failed) || 0,
    detailCoveragePercent: activeListings ? Math.round(detailsCurrent / activeListings * 10000) / 100 : 0,
    itemCoveragePercent: activeListings ? Math.round((Number(row.withItems) || 0) / activeListings * 10000) / 100 : 0,
    lastDetailSync: row.lastDetailSync ?? null,
    lastListingSync,
    listingSyncStale,
  };
}
