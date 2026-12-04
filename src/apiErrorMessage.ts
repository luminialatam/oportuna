export function apiErrorMessage(status: number, message?: unknown): string {
  if (typeof message === 'string' && message.trim()) return message.trim();
  if (status >= 500) return `El servidor respondió HTTP ${status} sin entregar un detalle. Revisa el log del servidor.`;
  return `No se pudo completar la solicitud (HTTP ${status}).`;
}
