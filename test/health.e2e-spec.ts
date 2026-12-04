import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers';

// Runs against the real database in DATABASE_URL (CI provides PostgreSQL 16).
describe('health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health/live -> 200 without a token', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200, { status: 'ok' });
  });

  it('GET /health (old path) -> 200', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
  });

  it('serves the staff console at /admin/ with safe headers', async () => {
    const res = await request(app.getHttpServer()).get('/admin/').expect(200);
    expect(res.text).toContain('<html lang="ar" dir="rtl">');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('GET / and /admin redirect to the staff console', async () => {
    await request(app.getHttpServer()).get('/').expect(302).expect('Location', '/admin/');
    await request(app.getHttpServer()).get('/admin').expect(301).expect('Location', '/admin/');
  });

  it('POST / is not redirected', async () => {
    await request(app.getHttpServer()).post('/').expect(404);
  });

  it('GET /health/ready -> 200 with database up', async () => {
    await request(app.getHttpServer()).get('/health/ready').expect(200, { status: 'ok', database: 'up' });
  });
});
