import { readApiJson } from './apiResponse.js';

const retryDelays = [0, 700, 1800];
const attemptTimeoutMs = 10_000;

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, delay);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Retry only the read operation. Writes must never be replayed automatically. */
export async function readTracking<T>(url: string, signal: AbortSignal): Promise<T> {
  let reference = '';
  for (let attempt = 0; attempt < retryDelays.length; attempt++) {
    if (retryDelays[attempt]) await waitForRetry(retryDelays[attempt], signal);
    if (signal.aborted) throw signal.reason;
    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(() => controller.abort(), attemptTimeoutMs);
    let retry = false;
    try {
      const response = await fetch(url, {
        credentials: 'same-origin', cache: 'no-store',
        headers: { Accept: 'application/json' }, signal: controller.signal,
      });
      const requestId = response.headers.get('X-Request-Id') ?? '';
      if (/^[A-Z0-9]{12}$/.test(requestId)) reference = requestId;
      if (response.status === 401) throw new TrackingAccessError('Inicia sesión nuevamente para consultar el seguimiento.');
      if (response.status === 403) throw new TrackingAccessError('No tienes acceso al seguimiento de esta empresa.');
      if (response.status === 429) throw new TrackingAccessError('Hay demasiadas solicitudes. Espera un momento y reintenta.');
      if (response.status >= 500) { retry = true; }
      else {
        let data: T & { error?: string };
        try { data = await readApiJson<T & { error?: string }>(response); }
        catch (error) {
          if (response.status === 404) throw new TrackingAccessError('El servicio de seguimiento no está disponible.');
          retry = true;
          throw error;
        }
        if (!response.ok) throw new TrackingAccessError(data.error || 'No se pudo consultar el seguimiento.');
        return data;
      }
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      if (error instanceof TrackingAccessError) throw error;
      retry = true;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
    if (!retry) break;
  }
  throw new Error('El servicio de seguimiento no responde correctamente. Intenta nuevamente en unos segundos.' + (reference ? ` Referencia: ${reference}.` : ''));
}

class TrackingAccessError extends Error {}
