const request = require('supertest');
const app = require('../src/app');
const { setupDatabase, clearTables, seedOperators, teardownDatabase } = require('./helpers');

let tokens = {};
let merchantId = null;

const testMerchant = {
  name: 'Test Restaurant',
  category: 'Food & Beverage',
  city: 'Casablanca',
  contact_email: 'owner@testrestaurant.com',
  contact_phone: '+212600000000',
};

beforeAll(async () => {
  await setupDatabase();
});

beforeEach(async () => {
  await clearTables();
  tokens = await seedOperators();

  // Create a merchant for use in tests
  const res = await request(app)
    .post('/api/merchants')
    .set('Authorization', `Bearer ${tokens.adminToken}`)
    .send(testMerchant);
  merchantId = res.body.data.id;
});

afterAll(async () => {
  await clearTables();
  await teardownDatabase();
});

describe('POST /api/merchants', () => {
  it('should create a merchant', async () => {
    const res = await request(app)
      .post('/api/merchants')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ ...testMerchant, name: 'Another Shop', contact_email: 'other@shop.com' });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('pending_kyb');
  });

  it('should require authentication', async () => {
    const res = await request(app).post('/api/merchants').send(testMerchant);
    expect(res.status).toBe(401);
  });

  it('should reject invalid data', async () => {
    const res = await request(app)
      .post('/api/merchants')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ name: 'X' }); // missing required fields

    expect(res.status).toBe(422);
  });
});

describe('GET /api/merchants', () => {
  it('should list merchants', async () => {
    const res = await request(app)
      .get('/api/merchants')
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.merchants).toBeInstanceOf(Array);
    expect(res.body.data.total).toBeGreaterThanOrEqual(1);
  });

  it('should filter by status', async () => {
    const res = await request(app)
      .get('/api/merchants?status=pending_kyb')
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
    res.body.data.merchants.forEach(m => expect(m.status).toBe('pending_kyb'));
  });
});

describe('GET /api/merchants/:id', () => {
  it('should return merchant details', async () => {
    const res = await request(app)
      .get(`/api/merchants/${merchantId}`)
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(merchantId);
  });

  it('should return 404 for unknown merchant', async () => {
    const res = await request(app)
      .get('/api/merchants/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/merchants/:id', () => {
  it('should update merchant details', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ city: 'Rabat' });

    expect(res.status).toBe(200);
    expect(res.body.data.city).toBe('Rabat');
  });
});

describe('DELETE /api/merchants/:id', () => {
  it('should allow admin to delete', async () => {
    const res = await request(app)
      .delete(`/api/merchants/${merchantId}`)
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
  });

  it('should deny non-admin delete', async () => {
    const res = await request(app)
      .delete(`/api/merchants/${merchantId}`)
      .set('Authorization', `Bearer ${tokens.operatorToken}`);

    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/merchants/:id/pricing-tier', () => {
  it('should allow admin to update pricing tier', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/pricing-tier`)
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ pricing_tier: 'premium' });

    expect(res.status).toBe(200);
    expect(res.body.data.pricing_tier).toBe('premium');
  });

  it('should deny non-admin pricing tier update', async () => {
    const res = await request(app)
      .patch(`/api/merchants/${merchantId}/pricing-tier`)
      .set('Authorization', `Bearer ${tokens.operatorToken}`)
      .send({ pricing_tier: 'premium' });

    expect(res.status).toBe(403);
  });
});
