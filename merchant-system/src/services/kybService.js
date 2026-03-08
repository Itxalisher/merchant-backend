const pool = require('../db/pool');
const { AppError } = require('../middleware/errorHandler');

async function uploadDocument(merchantId, data, operatorId) {
  const { document_type, file_name, file_url, notes } = data;

  // Check merchant exists
  const { rows: mRows } = await pool.query('SELECT id FROM merchants WHERE id = $1', [merchantId]);
  if (!mRows[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');

  // Upsert — replace existing doc of same type
  const { rows } = await pool.query(
    `INSERT INTO kyb_documents (merchant_id, document_type, file_name, file_url, notes)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (merchant_id, document_type)
     DO UPDATE SET file_name = $3, file_url = $4, notes = $5, status = 'uploaded', verified_by = NULL, verified_at = NULL, updated_at = NOW()
     RETURNING *`,
    [merchantId, document_type, file_name, file_url, notes || null]
  );
  return rows[0];
}

async function verifyDocument(merchantId, documentId, operatorId) {
  const { rows } = await pool.query(
    `UPDATE kyb_documents SET status = 'verified', verified_by = $1, verified_at = NOW(), updated_at = NOW()
     WHERE id = $2 AND merchant_id = $3
     RETURNING *`,
    [operatorId, documentId, merchantId]
  );
  if (!rows[0]) throw new AppError('Document not found.', 404, 'NOT_FOUND');
  return rows[0];
}

async function rejectDocument(merchantId, documentId, operatorId, notes) {
  const { rows } = await pool.query(
    `UPDATE kyb_documents SET status = 'rejected', verified_by = $1, verified_at = NOW(), notes = $2, updated_at = NOW()
     WHERE id = $3 AND merchant_id = $4
     RETURNING *`,
    [operatorId, notes, documentId, merchantId]
  );
  if (!rows[0]) throw new AppError('Document not found.', 404, 'NOT_FOUND');
  return rows[0];
}

async function getDocuments(merchantId) {
  const { rows: mRows } = await pool.query('SELECT id FROM merchants WHERE id = $1', [merchantId]);
  if (!mRows[0]) throw new AppError('Merchant not found.', 404, 'NOT_FOUND');

  const { rows } = await pool.query(
    `SELECT kd.*, o.full_name AS verified_by_name
     FROM kyb_documents kd
     LEFT JOIN operators o ON kd.verified_by = o.id
     WHERE kd.merchant_id = $1
     ORDER BY kd.uploaded_at ASC`,
    [merchantId]
  );
  return rows;
}

module.exports = { uploadDocument, verifyDocument, rejectDocument, getDocuments };
