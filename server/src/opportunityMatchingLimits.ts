export function limitMatchCandidates<T>(rows: T[], limit: number): { rows: T[]; limited: boolean } {
  const boundedLimit = Math.max(1, Math.trunc(limit) || 1);
  return { rows: rows.slice(0, boundedLimit), limited: rows.length > boundedLimit };
}

type ListingCode = { codigo_externo: string };

export function preserveMatchOrder<T extends ListingCode>(orderedMatches: T[], visibleCodes: ReadonlySet<string>): T[] {
  const seen = new Set<string>();
  return orderedMatches.filter(item => {
    const code = String(item.codigo_externo);
    if (!visibleCodes.has(code) || seen.has(code)) return false;
    seen.add(code);
    return true;
  });
}

export class OpportunityMatchCapacityError extends Error {
  constructor() {
    super('El análisis de oportunidades está ocupado. Espera unos segundos e inténtalo de nuevo.');
    this.name = 'OpportunityMatchCapacityError';
  }
}

export function createMatchEvaluationGate(maxConcurrent: number) {
  const limit = Math.max(1, Math.trunc(maxConcurrent) || 1);
  let active = 0;
  return {
    acquire(): (() => void) | null {
      if (active >= limit) return null;
      active++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active = Math.max(0, active - 1);
      };
    },
    current(): number { return active; },
  };
}
