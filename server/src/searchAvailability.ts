/** Keep free-text results focused on current opportunities by default.
 * Exact-code lookups and explicit searches for non-published states can still
 * retrieve historical notices for verification.
 */
export function defaultOpenListingClause(states: number[], exactCode: string | null): string | null {
  if (exactCode || states.some((state) => state !== 5)) return null;
  return "(l.codigo_estado=5 AND (l.fecha_cierre IS NULL OR l.fecha_cierre>=UTC_TIMESTAMP()))";
}
