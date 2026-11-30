export type ResourceResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export type QueryView = 'loading' | 'error' | 'empty' | 'results';

export function queryView(input: { loading: boolean; error: string; hasLoaded: boolean; count: number }): QueryView {
  if (input.loading && !input.hasLoaded) return 'loading';
  if (input.error && input.count === 0) return 'error';
  return input.count > 0 ? 'results' : 'empty';
}

/** Capture one request's failure so sibling requests can still render their own results. */
export async function captureResource<T>(load: () => Promise<T>, fallback: string): Promise<ResourceResult<T>> {
  try {
    return { ok: true, value: await load() };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : fallback };
  }
}
