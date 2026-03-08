const request = require('supertest');
const app = require('../src/app');
const { setupDatabase, clearTables, seedOperators, teardownDatabase } = require('./helpers');

let tokens = {};
let merchantId = null;

const docs = [
  { document_type: 'business_registration', file_name: 'reg.pdf', file_url: 'https://files.example.com/reg.pdf' },
  { document_type: 'owner_identity', file_name: 'id.pdf', file_url: 'https://files.example.com/id.pdf' },
  { document_type: 'bank_account_proof', file_name: 'bank.pdf', file_url: 'https://files.example.com/bank.pdf' },
];

beforeAll(async () => {
  await setupDatabase();
});

beforeEach(async () => {
  await clearTables();
  tokens = await seedOperators();

  const res = await request(app)
    .post('/api/merchants')
    .set('Authorization', `Bearer ${tokens.adminToken}`)
    .send({ name: 'KYB Merchant', category: 'Retail', city: 'Casablanca', contact_email: 'kyb@merchant.com' });

  merchantId = res.body.data.id;
});

afterAll(async () => {
  await clearTables();
  await teardownDatabase();
});

describe('KYB Document Upload', () => {
  it('should upload a document', async () => {
    const res = await request(app)
      .post(`/api/merchants/${merchantId}/documents`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send(docs[0]);

    expect(res.status).toBe(201);
    expect(res.body.data.document_type).toBe('business_registration');
    expect(res.body.data.status).toBe('uploaded');
  });

  it('should replace existing document of same type', async () => {
    await request(app)
      .post(`/api/merchants/${merchantId}/documents`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send(docs[0]);

    const res = await request(app)
      .post(`/api/merchants/${merchantId}/documents`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ ...docs[0], file_name: 'new_reg.pdf' });

    expect(res.status).toBe(201);
    expect(res.body.data.file_name).toBe('new_reg.pdf');
  });
});

describe('KYB Document Verification', () => {
  let docId;

  beforeEach(async () => {
    const res = await request(app)
      .post(`/api/merchants/${merchantId}/documents`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send(docs[0]);
    docId = res.body.data.id;
  });

  it('should verify a document', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/documents/${docId}/verify`)
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('verified');
  });

  it('should reject a document with notes', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/documents/${docId}/reject`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ notes: 'Document is blurry' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('rejected');
  });
});

describe('KYB Status Transitions', () => {
  async function uploadAndVerifyAll() {
    for (const doc of docs) {
      const res = await request(app)
        .post(`/api/merchants/${merchantId}/documents`)
        .set('Authorization', `Bearer ${tokens.adminToken}`)
        .send(doc);
      await request(app)
        .patch(`/api/merchants/${merchantId}/documents/${res.body.data.id}/verify`)
        .set('Authorization', `Bearer ${tokens.adminToken}`);
    }
  }

  it('should reject activation without all documents verified', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'active' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('MISSING_DOCUMENTS');
  });

  it('should activate merchant when all documents are verified', async () => {
    await uploadAndVerifyAll();

    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'active', reason: 'All documents verified' });

    expect(res.status).toBe(200);
    expect(res.body.data.newStatus).toBe('active');
  });

  it('should allow suspending an active merchant', async () => {
    await uploadAndVerifyAll();
    await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'active' });

    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'suspended', reason: 'Compliance issue' });

    expect(res.status).toBe(200);
    expect(res.body.data.newStatus).toBe('suspended');
  });

  it('should reject invalid transition: suspended → pending_kyb', async () => {
    await uploadAndVerifyAll();
    await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'active' });
    await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'suspended' });

    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'pending_kyb' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('should reject same status transition', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'pending_kyb' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SAME_STATUS');
  });

  it('should record status history', async () => {
    await uploadAndVerifyAll();
    await request(app)
      .patch(`/api/merchants/${merchantId}/status`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ status: 'active', reason: 'Approved' });

    const res = await request(app)
      .get(`/api/merchants/${merchantId}/history`)
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].new_status).toBe('active');
    expect(res.body.data[0].changed_by_name).toBeDefined();
  });
});
