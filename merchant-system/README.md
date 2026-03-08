# Merchant Management System

A production-grade backend for managing merchants through the KYB (Know Your Business) verification process. Built with Node.js, Express, and PostgreSQL.

---

## Features

- **JWT Authentication** — Access tokens (15 min) + refresh tokens (7 days), account lockout after failed attempts
- **Merchant Management** — CRUD with search/filter by status, city, category
- **KYB Verification** — Document upload, per-document verification, strict status transition rules
- **Immutable Audit Log** — Every status change is permanently recorded with operator identity
- **Webhooks** — HMAC-signed event delivery with automatic retries (non-blocking)
- **Role-based Access Control** — Admin vs Operator roles with endpoint-level enforcement

---

## Prerequisites

- Node.js >= 20
- PostgreSQL >= 15
- npm >= 9

---

## Setup

### 1. Clone and install

```bash
git clone <repo-url>
cd merchant-management-system
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=merchant_db
DB_USER=postgres
DB_PASSWORD=yourpassword
JWT_SECRET=change-this-to-a-long-random-string
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=change-this-too
JWT_REFRESH_EXPIRES_IN=7d
BCRYPT_ROUNDS=12
MAX_LOGIN_ATTEMPTS=5
LOCKOUT_DURATION_MINUTES=15
WEBHOOK_SECRET=your-webhook-signing-secret
WEBHOOK_RETRY_ATTEMPTS=3
WEBHOOK_RETRY_DELAY_MS=5000
```

### 3. Create the database

```bash
psql -U postgres -c "CREATE DATABASE merchant_db;"
```

### 4. Run migrations

```bash
npm run migrate
```

### 5. Seed an admin operator (one-time)

```bash
node scripts/seed-admin.js
```

This creates: `admin@example.com` / `Admin123!`

### 6. Start the server

```bash
# Development (auto-reload)
npm run dev

# Production
npm start
```

Server runs on `http://localhost:3000`

---

## Running Tests

```bash
# Requires a test PostgreSQL database
# Set DB_NAME=merchant_test_db in your .env (or use a separate .env.test)

npm test
npm run test:coverage
```

---

## API Reference

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/login` | Login with email/password |
| POST | `/api/auth/refresh` | Refresh access token |
| POST | `/api/auth/logout` | Revoke refresh token |
| GET | `/api/auth/me` | Get current operator |

**Login request:**
```json
{ "email": "admin@example.com", "password": "Admin123!" }
```

**Login response:**
```json
{
  "success": true,
  "data": {
    "access_token": "eyJ...",
    "refresh_token": "abc123...",
    "expires_in": 900
  }
}
```

All protected routes require: `Authorization: Bearer <access_token>`

---

### Merchants

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/merchants` | Any | Create merchant |
| GET | `/api/merchants` | Any | List/search merchants |
| GET | `/api/merchants/:id` | Any | Get merchant details |
| PATCH | `/api/merchants/:id` | Any | Update merchant info |
| DELETE | `/api/merchants/:id` | Admin | Delete merchant |
| PATCH | `/api/merchants/:id/pricing-tier` | Admin | Update pricing tier |
| PATCH | `/api/merchants/:id/status` | Any | Change KYB status |
| GET | `/api/merchants/:id/history` | Any | View status history |

**Create merchant:**
```json
{
  "name": "Atlas Pharmacy",
  "category": "Healthcare",
  "city": "Casablanca",
  "contact_email": "contact@atlaspharmacy.ma",
  "contact_phone": "+212600123456",
  "address": "123 Rue Hassan II",
  "pricing_tier": "standard"
}
```

**Filter merchants:**
```
GET /api/merchants?status=active&city=Casablanca&page=1&limit=20
```

**Change status:**
```json
{ "status": "active", "reason": "All documents verified and approved" }
```

**Valid status transitions:**
```
pending_kyb → active (requires all 3 documents verified)
pending_kyb → suspended
active → suspended
suspended → active (requires documents still verified)
```

---

### KYB Documents

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/merchants/:id/documents` | Upload a document |
| GET | `/api/merchants/:id/documents` | List all documents |
| PATCH | `/api/merchants/:id/documents/:docId/verify` | Mark document verified |
| PATCH | `/api/merchants/:id/documents/:docId/reject` | Reject document |

Required document types before activation:
- `business_registration`
- `owner_identity`
- `bank_account_proof`

**Upload document:**
```json
{
  "document_type": "business_registration",
  "file_name": "registration_cert.pdf",
  "file_url": "https://storage.example.com/docs/cert.pdf",
  "notes": "Official certificate from Ministry of Commerce"
}
```

---

### Webhooks

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/webhooks/subscriptions` | Any | Register a webhook URL |
| GET | `/api/webhooks/subscriptions` | Any | List subscriptions |
| DELETE | `/api/webhooks/subscriptions/:id` | Admin | Remove subscription |

**Register webhook:**
```json
{
  "url": "https://your-system.example.com/receive",
  "events": ["merchant.approved", "merchant.suspended"]
}
```

**Webhook payload delivered to your URL:**
```json
{
  "event": "merchant.approved",
  "data": { "merchant_id": "uuid", "name": "Atlas Pharmacy", "status": "active" },
  "timestamp": "2024-01-01T12:00:00.000Z"
}
```

**Verifying webhook signature:**
```javascript
const crypto = require('crypto');
const signature = req.headers['x-webhook-signature'];
const expected = 'sha256=' + crypto.createHmac('sha256', YOUR_WEBHOOK_SECRET)
  .update(JSON.stringify(req.body))
  .digest('hex');
const valid = crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
```

---

## Security Notes

- Passwords are hashed with bcrypt (12 rounds)
- JWT secrets and all credentials must be in `.env` — never commit secrets
- Account lockout after 5 failed login attempts (15-minute cooldown)
- All inputs validated with Joi before processing
- Webhook payloads are HMAC-SHA256 signed
- Admin role required for deletions and pricing tier changes

---

## Project Structure

```
src/
├── app.js                  # Express app setup
├── routes/                 # HTTP route definitions
│   ├── auth.js
│   ├── merchants.js
│   └── webhooks.js
├── controllers/            # Request/response handling
│   ├── authController.js
│   ├── merchantController.js
│   ├── kybController.js
│   └── webhookController.js
├── services/               # Business logic
│   ├── authService.js
│   ├── merchantService.js
│   ├── kybService.js
│   └── webhookService.js
├── middleware/
│   ├── auth.js             # JWT authentication
│   ├── validate.js         # Joi validation schemas
│   └── errorHandler.js     # Centralised error handling
└── db/
    ├── pool.js             # PostgreSQL connection pool
    └── migrate.js          # Migration runner

migrations/
└── 001_initial_schema.sql

tests/
├── helpers.js
├── auth.test.js
├── merchants.test.js
├── kyb.test.js
└── webhooks.test.js
```
