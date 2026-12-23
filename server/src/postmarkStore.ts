import pool from './db.js';
import type { PostmarkEvent, PostmarkOutcome, PostmarkStore } from './postmarkTransport.js';

export const postmarkStore: PostmarkStore = {
  async create(id, purpose) {
    await pool.execute('INSERT INTO transactional_mail_tracking (correlation_id, purpose, submission_state, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [id, purpose, 'pending']);
  },
  async submitted(id: string, outcome: PostmarkOutcome, messageId: string | null) {
    await pool.execute('UPDATE transactional_mail_tracking SET submission_state=?, provider_message_id=COALESCE(provider_message_id, ?), submitted_at=UTC_TIMESTAMP() WHERE correlation_id=?', [outcome, messageId, id]);
  },
  async event(event: PostmarkEvent) {
    // Separate timestamps make duplicate and out-of-order webhooks harmless.
    const sql = event.kind === 'delivered'
      ? 'UPDATE transactional_mail_tracking SET provider_message_id=COALESCE(provider_message_id, ?), delivered_at=COALESCE(delivered_at, ?) WHERE correlation_id=? AND (provider_message_id IS NULL OR provider_message_id=?)'
      : 'UPDATE transactional_mail_tracking SET provider_message_id=COALESCE(provider_message_id, ?), bounced_at=COALESCE(bounced_at, ?), bounce_code=COALESCE(bounce_code, ?) WHERE correlation_id=? AND (provider_message_id IS NULL OR provider_message_id=?)';
    const params = event.kind === 'delivered'
      ? [event.messageId, event.occurredAt, event.correlationId, event.messageId]
      : [event.messageId, event.occurredAt, event.bounceCode, event.correlationId, event.messageId];
    const [result] = await pool.execute(sql, params);
    return (result as { affectedRows: number }).affectedRows > 0;
  },
};
