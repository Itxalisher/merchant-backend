const crypto = require('crypto');
const pool = require('../db/pool');
require('dotenv').config();

const MAX_RETRIES = parseInt(process.env.WEBHOOK_RETRY_ATTEMPTS) || 3;
const RETRY_DELAY = parseInt(process.env.WEBHOOK_RETRY_DELAY_MS) || 5000;

async function createSubscription(url, events, operatorId) {
  const secret = crypto.randomBytes(32).toString('hex');
  const { rows } = await pool.query(
    `INSERT INTO webhook_subscriptions (url, secret, events, created_by)
     VALUES ($1, $2, $3, $4) RETURNING id, url, events, is_active, created_at`,
    [url, secret, events, operatorId]
  );
  // Return secret once — never shown again
  return { ...rows[0], secret };
}

async function listSubscriptions() {
  const { rows } = await pool.query(
    'SELECT id, url, events, is_active, created_at FROM webhook_subscriptions ORDER BY created_at DESC'
  );
  return rows;
}

async function deleteSubscription(id) {
  const { rows } = await pool.query('DELETE FROM webhook_subscriptions WHERE id = $1 RETURNING id', [id]);
  return rows[0] || null;
}

async function dispatchEvent(eventType, payload) {
  const { rows: subs } = await pool.query(
    `SELECT * FROM webhook_subscriptions WHERE is_active = TRUE AND $1 = ANY(events)`,
    [eventType]
  );

  // Fire-and-forget — does not block the caller
  for (const sub of subs) {
    const { rows: deliveryRows } = await pool.query(
      `INSERT INTO webhook_deliveries (subscription_id, event_type, payload) VALUES ($1, $2, $3) RETURNING id`,
      [sub.id, eventType, JSON.stringify(payload)]
    );
    const deliveryId = deliveryRows[0].id;
    // Deliver asynchronously
    setImmediate(() => deliverWithRetry(deliveryId, sub, eventType, payload, 0));
  }
}

async function deliverWithRetry(deliveryId, sub, eventType, payload, attempt) {
  const body = JSON.stringify({ event: eventType, data: payload, timestamp: new Date().toISOString() });
  const signature = signPayload(body, sub.secret);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(sub.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signature,
        'X-Webhook-Event': eventType,
      },
      body,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (response.ok) {
      await pool.query(
        `UPDATE webhook_deliveries SET status = 'delivered', attempt_count = $1, last_attempt_at = NOW(), last_response_code = $2, updated_at = NOW() WHERE id = $3`,
        [attempt + 1, response.status, deliveryId]
      );
      return;
    }

    throw new Error(`HTTP ${response.status}`);
  } catch (err) {
    const nextAttempt = attempt + 1;
    await pool.query(
      `UPDATE webhook_deliveries SET attempt_count = $1, last_attempt_at = NOW(), last_error = $2, updated_at = NOW() WHERE id = $3`,
      [nextAttempt, err.message, deliveryId]
    );

    if (nextAttempt < MAX_RETRIES) {
      setTimeout(() => deliverWithRetry(deliveryId, sub, eventType, payload, nextAttempt), RETRY_DELAY * nextAttempt);
    } else {
      await pool.query(
        `UPDATE webhook_deliveries SET status = 'failed', updated_at = NOW() WHERE id = $1`,
        [deliveryId]
      );
    }
  }
}

function signPayload(body, secret) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
}

module.exports = { createSubscription, listSubscriptions, deleteSubscription, dispatchEvent };
