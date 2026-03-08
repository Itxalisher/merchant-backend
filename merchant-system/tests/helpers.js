const pool = require('../src/db/pool');
const authService = require('../src/services/authService');

let adminOperator = null;
let operatorUser = null;
let adminToken = null;
let operatorToken = null;

async function setupDatabase() {
  // Run schema inline for tests
  await pool.query(`
    CREATE TABLE IF NOT EXISTS operators (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      full_name VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
      login_attempts INT NOT NULL DEFAULT 0,
      locked_until TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS merchants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name VARCHAR(255) NOT NULL,
      category VARCHAR(100) NOT NULL,
      city VARCHAR(100) NOT NULL,
      contact_email VARCHAR(255) NOT NULL,
      contact_phone VARCHAR(50),
      address TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'pending_kyb' CHECK (status IN ('pending_kyb', 'active', 'suspended')),
      pricing_tier VARCHAR(50) DEFAULT 'standard',
      created_by UUID REFERENCES operators(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS kyb_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      document_type VARCHAR(100) NOT NULL CHECK (document_type IN ('business_registration', 'owner_identity', 'bank_account_proof')),
      file_name VARCHAR(255) NOT NULL,
      file_url TEXT NOT NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'verified', 'rejected')),
      verified_by UUID REFERENCES operators(id),
      verified_at TIMESTAMPTZ,
      notes TEXT,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(merchant_id, document_type)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS merchant_status_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      previous_status VARCHAR(50),
      new_status VARCHAR(50) NOT NULL,
      changed_by UUID NOT NULL REFERENCES operators(id),
      reason TEXT,
      changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS webhook_subscriptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      url TEXT NOT NULL,
      secret VARCHAR(255) NOT NULL,
      events TEXT[] NOT NULL DEFAULT ARRAY['merchant.approved', 'merchant.suspended'],
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_by UUID REFERENCES operators(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      subscription_id UUID NOT NULL REFERENCES webhook_subscriptions(id),
      event_type VARCHAR(100) NOT NULL,
      payload JSONB NOT NULL,
      attempt_count INT NOT NULL DEFAULT 0,
      last_attempt_at TIMESTAMPTZ,
      status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
      last_response_code INT,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      operator_id UUID NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
      token_hash VARCHAR(255) NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function clearTables() {
  await pool.query('DELETE FROM webhook_deliveries');
  await pool.query('DELETE FROM webhook_subscriptions');
  await pool.query('DELETE FROM merchant_status_history');
  await pool.query('DELETE FROM kyb_documents');
  await pool.query('DELETE FROM merchants');
  await pool.query('DELETE FROM refresh_tokens');
  await pool.query('DELETE FROM operators');
}

async function seedOperators() {
  adminOperator = await authService.createOperator('admin@test.com', 'Admin123!', 'Admin User', 'admin');
  operatorUser = await authService.createOperator('op@test.com', 'Operator123!', 'Operator User', 'operator');
  const adminLogin = await authService.login('admin@test.com', 'Admin123!');
  const opLogin = await authService.login('op@test.com', 'Operator123!');
  adminToken = adminLogin.access_token;
  operatorToken = opLogin.access_token;
  return { adminOperator, operatorUser, adminToken, operatorToken };
}

async function teardownDatabase() {
  await pool.end();
}

module.exports = { setupDatabase, clearTables, seedOperators, teardownDatabase };
