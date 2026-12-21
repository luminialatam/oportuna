import { createHmac } from 'node:crypto';

type Parameters = Record<string, string>;
type Fetcher = typeof fetch;

export function signFlowParameters(parameters: Parameters, secret: string): string {
  const message = Object.keys(parameters).filter(key => key !== 's').sort()
    .map(key => key + parameters[key]).join('');
  return createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

export function createFlowSandboxClient(
  env: NodeJS.ProcessEnv = process.env,
  fetcher: Fetcher = fetch,
) {
  if (env.FLOW_SANDBOX_ENABLED !== 'true') throw new Error('Flow sandbox deshabilitado');
  const apiKey = env.FLOW_SANDBOX_API_KEY?.trim();
  const secret = env.FLOW_SANDBOX_SECRET_KEY?.trim();
  if (!apiKey || !secret) throw new Error('Faltan credenciales de Flow sandbox');
  const base = 'https://sandbox.flow.cl/api';

  async function request(path: 'payment/create' | 'payment/getStatus', values: Parameters, method: 'GET' | 'POST') {
    const params: Parameters = { ...values, apiKey: apiKey! };
    params.s = signFlowParameters(params, secret!);
    const form = new URLSearchParams(params);
    let response: Response;
    try {
      response = await fetcher(base + '/' + path + (method === 'GET' ? '?' + form : ''), {
        method, redirect: 'error', signal: AbortSignal.timeout(10000),
        ...(method === 'POST' ? { body: form } : {}),
      });
    } catch {
      throw new Error('No fue posible conectar con Flow sandbox');
    }
    if (!response.ok) throw new Error('Flow sandbox respondió con error');
    try {
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
      return data as Record<string, unknown>;
    } catch {
      throw new Error('Respuesta inválida de Flow sandbox');
    }
  }

  return {
    async createPayment(input: {
      commerceOrder: string; subject: string; amount: number; email: string;
      confirmationUrl: string; returnUrl: string;
    }) {
      if (!input.commerceOrder || !input.subject || !input.email ||
        !Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('Orden inválida');
      for (const value of [input.confirmationUrl, input.returnUrl]) {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('URL inválida');
      }
      const data = await request('payment/create', {
        commerceOrder: input.commerceOrder, subject: input.subject,
        amount: String(input.amount), currency: 'CLP', email: input.email,
        urlConfirmation: input.confirmationUrl, urlReturn: input.returnUrl, timeout: '900',
      }, 'POST');
      if (typeof data.token !== 'string' || !data.token || typeof data.url !== 'string') {
        throw new Error('Respuesta inválida de Flow sandbox');
      }
      let url: URL;
      try { url = new URL(data.url); } catch { throw new Error('URL de Flow inválida'); }
      if (url.origin !== 'https://sandbox.flow.cl' || url.username || url.password) {
        throw new Error('URL de Flow inválida');
      }
      url.searchParams.set('token', data.token);
      return { token: data.token, checkoutUrl: url.toString() };
    },
    async getPaymentStatus(token: string) {
      if (!token || token.length > 512) throw new Error('Token inválido');
      const data = await request('payment/getStatus', { token }, 'GET');
      if (typeof data.commerceOrder !== 'string' || !Number.isInteger(data.status) ||
        typeof data.amount !== 'number' || data.currency !== 'CLP') {
        throw new Error('Estado de pago inválido');
      }
      return data;
    },
  };
}
