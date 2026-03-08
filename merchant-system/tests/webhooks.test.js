const request = require('supertest');
const app = require('../src/app');
const { setupDatabase, clearTables, seedOperators, teardownDatabase } = require('./helpers');

let tokens = {};

beforeAll(async () => {
  await setupDatabase();
});

beforeEach(async () => {
  await clearTables();
  tokens = await seedOperators();
});

afterAll(async () => {
  await clearTables();
  await teardownDatabase();
});

describe('Webhook Subscriptions', () => {
  it('should create a subscription and return secret', async () => {
    const res = await request(app)
      .post('/api/webhooks/subscriptions')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ url: 'https://example.com/webhook', events: ['merchant.approved'] });

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('secret');
    expect(res.body.data).toHaveProperty('url');
  });

  it('should list subscriptions without secrets', async () => {
    await request(app)
      .post('/api/webhooks/subscriptions')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ url: 'https://example.com/webhook', events: ['merchant.approved'] });

    const res = await request(app)
      .get('/api/webhooks/subscriptions')
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0]).not.toHaveProperty('secret');
  });

  it('should allow admin to delete a subscription', async () => {
    const create = await request(app)
      .post('/api/webhooks/subscriptions')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ url: 'https://example.com/webhook', events: ['merchant.suspended'] });

    const id = create.body.data.id;

    const res = await request(app)
      .delete(`/api/webhooks/subscriptions/${id}`)
      .set('Authorization', `Bearer ${tokens.adminToken}`);

    expect(res.status).toBe(200);
  });

  it('should deny operator from deleting a subscription', async () => {
    const create = await request(app)
      .post('/api/webhooks/subscriptions')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ url: 'https://example.com/webhook', events: ['merchant.suspended'] });

    const id = create.body.data.id;

    const res = await request(app)
      .delete(`/api/webhooks/subscriptions/${id}`)
      .set('Authorization', `Bearer ${tokens.operatorToken}`);

    expect(res.status).toBe(403);
  });

  it('should reject invalid webhook url', async () => {
    const res = await request(app)
      .post('/api/webhooks/subscriptions')
      .set('Authorization', `Bearer ${tokens.adminToken}`)
      .send({ url: 'not-a-url', events: ['merchant.approved'] });

    expect(res.status).toBe(422);
  });
});
