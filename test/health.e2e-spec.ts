import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp, CONTENT_SECURITY_POLICY } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { createTestApp } from './helpers';

// Runs against the real database in DATABASE_URL (CI provides PostgreSQL 18, the production version).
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

  it('sends a strict Content-Security-Policy on the console and the API', async () => {
    for (const path of ['/admin/', '/admin/app.js', '/health/live']) {
      const res = await request(app.getHttpServer()).get(path).expect(200);
      const csp = res.headers['content-security-policy'];
      expect(csp).toBe(CONTENT_SECURITY_POLICY);
      expect(csp).toContain("script-src 'self'");
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
      expect(csp).toContain("frame-ancestors 'none'");
      expect(res.headers['permissions-policy']).toContain('camera=()');
      expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    }
  });

  it('sends HSTS only in production', async () => {
    const res = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(res.headers['strict-transport-security']).toBeUndefined();
    // Same pipeline with only the environment name switched to production.
    const parsed = parseEnv(process.env);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const prod = moduleRef.createNestApplication();
    configureApp(prod, { ...parsed.env, nodeEnv: 'production' });
    await prod.init();
    try {
      const prodRes = await request(prod.getHttpServer()).get('/health/live').expect(200);
      expect(prodRes.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    } finally {
      await prod.close();
    }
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
