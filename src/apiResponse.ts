/** Read API responses without exposing proxy or hosting HTML. */
export async function readApiJson<T>(response: Response): Promise<T> {
  const unavailable = 'El servicio no está disponible temporalmente. Intenta nuevamente en unos segundos.';
  if ([502, 503, 504].includes(response.status)) throw new Error(unavailable);
  if (response.status === 204) return {} as T;
  const contentType = response.headers.get('content-type') ?? '';
  if (!/(?:application\/json|\+json)(?:\s*;|\s*$)/i.test(contentType)) {
    if (response.status === 401) throw new Error('Tu sesión venció. Inicia sesión nuevamente.');
    throw new Error(unavailable);
  }
  try {
    return await response.json() as T;
  } catch {
    throw new Error('No se pudo leer la respuesta del servicio. Intenta nuevamente.');
  }
}

export async function fetchApiJson<T>(url: string, options: RequestInit = {}, timeoutMs = 45000): Promise<T> {
  const controller = new AbortController();
  const external = options.signal;
  const cancel = () => controller.abort();
  if (external?.aborted) cancel();
  else external?.addEventListener('abort', cancel, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetch(url, { credentials: 'same-origin', ...options, signal: controller.signal });
    const data = await readApiJson<T & { error?: string; requestId?: string }>(response);
    if (!response.ok) {
      const message = data?.error || (response.status === 401 ? 'Tu sesión venció. Inicia sesión nuevamente.' : 'No fue posible completar la solicitud.');
      const reference = typeof data?.requestId === 'string' && data.requestId ? ` Referencia: ${data.requestId}.` : '';
      throw new Error(`${message}${reference}`);
    }
    return data;
  } catch (error) {
    if (timedOut) throw new Error('La consulta está tardando más de lo esperado. Intenta nuevamente.');
    if (external?.aborted) throw new DOMException('Solicitud cancelada', 'AbortError');
    if (error instanceof TypeError) throw new Error('No se pudo conectar con el servicio. Revisa tu conexión e intenta nuevamente.');
    throw error;
  } finally {
    clearTimeout(timer);
    external?.removeEventListener('abort', cancel);
  }
}
