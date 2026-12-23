import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { MailMessage } from './emailService.js';

export function postmarkEnabled(env: NodeJS.ProcessEnv = process.env) {
  const value = env.POSTMARK_ENABLED?.trim().toLowerCase();
  if (value && value !== 'true' && value !== 'false') throw new Error('POSTMARK_CONFIGURATION_INVALID');
  return value === 'true';
}

export function postmarkConfig(env: NodeJS.ProcessEnv = process.env) {
  const token = env.POSTMARK_SERVER_TOKEN?.trim();
  const from = env.POSTMARK_FROM?.trim();
  const webhookSecret = env.POSTMARK_WEBHOOK_SECRET?.trim();
  if (!token || /\s/.test(token) || !from || !/^[^\s@<>]+@[^\s@<>]+$/.test(from) ||
      !webhookSecret || webhookSecret.length < 32 || /[\r\n]/.test(webhookSecret)) {
    throw new Error('POSTMARK_CONFIGURATION_INVALID');
  }
  return { token, from, webhookSecret };
}

export function authenticatePostmarkWebhook(header: string | undefined, env: NodeJS.ProcessEnv = process.env) {
  let secret: string;
  try { secret = postmarkConfig(env).webhookSecret; } catch { return false; }
  if (!header?.startsWith('Basic ')) return false;
  const expected = Buffer.from('leasy:' + secret).toString('base64');
  const actual = Buffer.from(header.slice(6));
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export type PostmarkOutcome = 'accepted' | 'unknown' | 'failed';
export type PostmarkEvent = {
  correlationId: string;
  messageId: string;
  kind: 'delivered' | 'bounced';
  occurredAt: Date;
  bounceCode: number | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePostmarkEvent(input: unknown): PostmarkEvent | null {
  if (!input || typeof input !== 'object') return null;
  const event = input as Record<string, any>;
  const kind = event.RecordType === 'Delivery' ? 'delivered' : event.RecordType === 'Bounce' ? 'bounced' : null;
  const correlationId = event.Metadata?.leasyCorrelationId;
  const messageId = event.MessageID;
  const time = kind === 'delivered' ? event.DeliveredAt : event.BouncedAt;
  if (!kind || typeof correlationId !== 'string' || !uuid.test(correlationId) ||
      typeof messageId !== 'string' || !uuid.test(messageId) || typeof time !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T/.test(time)) return null;
  const occurredAt = new Date(time);
  if (!Number.isFinite(occurredAt.getTime()) || occurredAt.getUTCFullYear() < 2000 || occurredAt.getUTCFullYear() > 2100) return null;
  return { correlationId, messageId, kind, occurredAt,
    bounceCode: kind === 'bounced' && Number.isSafeInteger(event.TypeCode) && event.TypeCode >= 0 && event.TypeCode <= 2147483647 ? event.TypeCode : null };
}

export interface PostmarkStore {
  create(id: string, purpose: 'verification' | 'password-reset'): Promise<void>;
  submitted(id: string, outcome: PostmarkOutcome, messageId: string | null): Promise<void>;
  event(event: PostmarkEvent): Promise<boolean>;
}

export async function sendPostmark(
  message: MailMessage, store: PostmarkStore, env: NodeJS.ProcessEnv = process.env,
  request: typeof fetch = fetch,
) {
  if (message.purpose !== 'verification' && message.purpose !== 'password-reset') throw new Error('POSTMARK_PURPOSE_INVALID');
  const config = postmarkConfig(env);
  const id = randomUUID();
  // A durable correlation record must exist before the provider can send.
  await store.create(id, message.purpose);
  let outcome: PostmarkOutcome = 'unknown';
  let messageId: string | null = null;
  try {
    const response = await request('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Postmark-Server-Token': config.token },
      body: JSON.stringify({
        From: config.from, To: message.to, Subject: message.subject, TextBody: message.text,
        MessageStream: 'outbound', TrackOpens: false, TrackLinks: 'None',
        Metadata: { leasyCorrelationId: id },
      }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    const body = await response.json().catch(() => null) as { ErrorCode?: number; MessageID?: string } | null;
    if (response.ok && body?.ErrorCode === 0 && typeof body.MessageID === 'string' && uuid.test(body.MessageID)) {
      messageId = body.MessageID;
      outcome = 'accepted';
    } else if (response.status >= 400 && response.status < 500 && body && typeof body.ErrorCode === 'number' && body.ErrorCode !== 0) {
      outcome = 'failed';
    }
  } catch {
    // A timeout can happen after acceptance. Never fall back or retry automatically.
  }
  try { await store.submitted(id, outcome, messageId); }
  catch { console.error('[email] postmark_tracking_update_failed'); }
  if (outcome !== 'accepted') throw new Error(outcome === 'failed' ? 'POSTMARK_REJECTED' : 'POSTMARK_OUTCOME_UNKNOWN');
  return 'accepted' as const;
}
