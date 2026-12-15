/** Read API responses without exposing HTML returned by a proxy or hosting error page. */
export async function readApiJson<T>(response: Response): Promise<T> {
  if (response.status === 204) return {} as T;
  const contentType = response.headers.get('content-type') ?? '';
  if (!/(?:application\/json|\+json)(?:\s*;|\s*$)/i.test(contentType)) {
    throw new Error('El servicio no devolvió una respuesta válida. Intenta nuevamente en unos segundos.');
  }
  try {
    return await response.json() as T;
  } catch {
    throw new Error('No se pudo leer la respuesta del servicio. Intenta nuevamente.');
  }
}
