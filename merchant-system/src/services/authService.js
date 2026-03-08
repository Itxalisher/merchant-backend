const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../db/pool');
const { AppError } = require('../middleware/errorHandler');
require('dotenv').config();

const MAX_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS) || 5;
const LOCKOUT_MINUTES = parseInt(process.env.LOCKOUT_DURATION_MINUTES) || 15;

async function login(email, password) {
  const { rows } = await pool.query('SELECT * FROM operators WHERE email = $1', [email]);
  const operator = rows[0];

  if (!operator) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  // Check lockout
  if (operator.locked_until && new Date(operator.locked_until) > new Date()) {
    const remaining = Math.ceil((new Date(operator.locked_until) - new Date()) / 60000);
    throw new AppError(`Account locked. Try again in ${remaining} minute(s).`, 423, 'ACCOUNT_LOCKED');
  }

  const valid = await bcrypt.compare(password, operator.password_hash);
  if (!valid) {
    const newAttempts = operator.login_attempts + 1;
    if (newAttempts >= MAX_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
      await pool.query(
        'UPDATE operators SET login_attempts = $1, locked_until = $2 WHERE id = $3',
        [newAttempts, lockedUntil, operator.id]
      );
      throw new AppError(`Too many failed attempts. Account locked for ${LOCKOUT_MINUTES} minutes.`, 423, 'ACCOUNT_LOCKED');
    }
    await pool.query('UPDATE operators SET login_attempts = $1 WHERE id = $2', [newAttempts, operator.id]);
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  // Reset attempts on success
  await pool.query('UPDATE operators SET login_attempts = 0, locked_until = NULL WHERE id = $1', [operator.id]);

  const accessToken = generateAccessToken(operator);
  const { refreshToken, tokenHash, expiresAt } = generateRefreshToken();

  await pool.query(
    'INSERT INTO refresh_tokens (operator_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [operator.id, tokenHash, expiresAt]
  );

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: 900, // 15 minutes
    operator: { id: operator.id, email: operator.email, full_name: operator.full_name, role: operator.role },
  };
}

async function refreshAccessToken(refreshToken) {
  const tokenHash = hashToken(refreshToken);
  const { rows } = await pool.query(
    'SELECT rt.*, o.* FROM refresh_tokens rt JOIN operators o ON rt.operator_id = o.id WHERE rt.token_hash = $1',
    [tokenHash]
  );

  const record = rows[0];
  if (!record || record.revoked || new Date(record.expires_at) < new Date()) {
    throw new AppError('Invalid or expired refresh token.', 401, 'INVALID_REFRESH_TOKEN');
  }

  const operator = {
    id: record.operator_id,
    email: record.email,
    full_name: record.full_name,
    role: record.role,
  };

  const accessToken = generateAccessToken(operator);
  return { access_token: accessToken, expires_in: 900 };
}

async function revokeRefreshToken(refreshToken) {
  const tokenHash = hashToken(refreshToken);
  await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1', [tokenHash]);
}

function generateAccessToken(operator) {
  return jwt.sign(
    { id: operator.id, email: operator.email, role: operator.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }
  );
}

function generateRefreshToken() {
  const refreshToken = crypto.randomBytes(64).toString('hex');
  const tokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  return { refreshToken, tokenHash, expiresAt };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createOperator(email, password, fullName, role = 'operator') {
  const rounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
  const passwordHash = await bcrypt.hash(password, rounds);
  const { rows } = await pool.query(
    'INSERT INTO operators (email, password_hash, full_name, role) VALUES ($1, $2, $3, $4) RETURNING id, email, full_name, role, created_at',
    [email, passwordHash, fullName, role]
  );
  return rows[0];
}

module.exports = { login, refreshAccessToken, revokeRefreshToken, createOperator };
