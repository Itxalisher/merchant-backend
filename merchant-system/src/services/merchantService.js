const pool = require('../db/pool');
const { AppError } = require('../middleware/errorHandler');

// Valid status transitions
const VALID_TRANSITIONS = {
  pending_kyb: ['active', 'suspended'],
  active: ['suspended'],
  suspended: ['active'],
};

// Required documents for activation
const REQUIRED_DOCUMENTS = ['business_registration', 'owner_identity', 'bank_account_proof'];

async function createMerchant(data, operatorId) {
  const { name, category, city, contact_email, contact_phone, address, pricing_tier } = data;
  const { rows } = await pool.query(
    `INSERT INTO merchants (name, category, city, contact_email, contact_phone, address, pricing_tier, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [name, category, city, contact_email, contact_phone || null, address || null, pricing_tier || 'standard', operatorId]
  );
  return rows[0];
}

async function getMerchantById(id) {
  const { rows } = await pool.query(
    `SELECT m.*, 
      json_agg(DISTINCT jsonb_build_object(
        'id', kd.id, 'document_type', kd.document_type, 'file_name', kd.file_name,
        'status', kd.status, 'uploaded_at', kd.uploaded_at, 'verified_at', kd.verified_at
      )) FILTER (WHERE kd.id IS NOT NULL) AS documents
     FROM merchants m
     LEFT JOIN kyb_documents kd ON kd.merchant_id = m.id
     WHERE m.id = $1
     GROUP BY m.id`,
    [id]
  );
  if (!rows[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');
  return rows[0];
}

async function listMerchants({ status, city, category, search, page = 1, limit = 20 }) {
  const conditions = [];
  const params = [];
  let idx = 1;

  if (status) { conditions.push(`m.status = $${idx++}`); params.push(status); }
  if (city) { conditions.push(`m.city ILIKE $${idx++}`); params.push(`%${city}%`); }
  if (category) { conditions.push(`m.category ILIKE $${idx++}`); params.push(`%${category}%`); }
  if (search) {
    conditions.push(`(m.name ILIKE $${idx} OR m.contact_email ILIKE $${idx})`);
    params.push(`%${search}%`);
    idx++;
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countResult = await pool.query(`SELECT COUNT(*) FROM merchants m ${whereClause}`, params);
  const total = parseInt(countResult.rows[0].count);

  params.push(limit, offset);
  const { rows } = await pool.query(
    `SELECT m.* FROM merchants m ${whereClause} ORDER BY m.created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
    params
  );

  return { merchants: rows, total, page, limit, total_pages: Math.ceil(total / limit) };
}

async function updateMerchant(id, data) {
  const fields = Object.keys(data);
  if (fields.length === 0) throw new AppError('No fields to update.', 400, 'NO_FIELDS');

  const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
  const values = fields.map(f => data[f]);

  const { rows } = await pool.query(
    `UPDATE merchants SET ${setClause}, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [id, ...values]
  );
  if (!rows[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');
  return rows[0];
}

async function updatePricingTier(id, pricingTier) {
  const { rows } = await pool.query(
    'UPDATE merchants SET pricing_tier = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
    [pricingTier, id]
  );
  if (!rows[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');
  return rows[0];
}

async function deleteMerchant(id) {
  const { rows } = await pool.query('DELETE FROM merchants WHERE id = $1 RETURNING id', [id]);
  if (!rows[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');
}

async function changeMerchantStatus(merchantId, newStatus, operatorId, reason) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query('SELECT * FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
    const merchant = rows[0];
    if (!merchant) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');

    const currentStatus = merchant.status;
    if (currentStatus === newStatus) {
      throw new AppError(`Merchant is already in '${newStatus}' status.`, 409, 'SAME_STATUS');
    }

    const allowed = VALID_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(newStatus)) {
      throw new AppError(
        `Invalid status transition from '${currentStatus}' to '${newStatus}'. Allowed: ${allowed.join(', ') || 'none'}.`,
        422, 'INVALID_TRANSITION'
      );
    }

    // Enforce document check before activating
    if (newStatus === 'active') {
      await assertAllDocumentsVerified(client, merchantId);
    }

    await client.query('UPDATE merchants SET status = $1, updated_at = NOW() WHERE id = $2', [newStatus, merchantId]);
    await client.query(
      `INSERT INTO merchant_status_history (merchant_id, previous_status, new_status, changed_by, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [merchantId, currentStatus, newStatus, operatorId, reason || null]
    );

    await client.query('COMMIT');
    return { merchantId, previousStatus: currentStatus, newStatus };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function assertAllDocumentsVerified(client, merchantId) {
  const { rows } = await client.query(
    `SELECT document_type, status FROM kyb_documents WHERE merchant_id = $1`,
    [merchantId]
  );

  const verified = rows.filter(r => r.status === 'verified').map(r => r.document_type);
  const missing = REQUIRED_DOCUMENTS.filter(d => !verified.includes(d));

  if (missing.length > 0) {
    throw new AppError(
      `Cannot activate merchant. Missing or unverified documents: ${missing.map(d => d.replace(/_/g, ' ')).join(', ')}.`,
      422, 'MISSING_DOCUMENTS'
    );
  }
}

async function getMerchantHistory(merchantId) {
  const { rows: merchant } = await pool.query('SELECT id FROM merchants WHERE id = $1', [merchantId]);
  if (!merchant[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');

  const { rows } = await pool.query(
    `SELECT h.*, o.full_name AS changed_by_name, o.email AS changed_by_email
     FROM merchant_status_history h
     JOIN operators o ON h.changed_by = o.id
     WHERE h.merchant_id = $1
     ORDER BY h.changed_at DESC`,
    [merchantId]
  );
  return rows;
}

module.exports = {
  createMerchant, getMerchantById, listMerchants, updateMerchant,
  updatePricingTier, deleteMerchant, changeMerchantStatus, getMerchantHistory,
};
