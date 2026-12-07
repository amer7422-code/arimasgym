import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// F-54 acceptance criteria AC-1 to AC-4 (AC-5 is the full regression suite, AC-6 the browser test).
describe('branch rooms, zones and resources (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249950000001', [{ role: 'OWNER' }])).token;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'RES1', name: 'فرع الموارد' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'RES2', name: 'فرع آخر' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249950000002', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.rec1 = (await staffWithToken(app, prisma, '+249950000003', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    tok.rec2 = (await staffWithToken(app, prisma, '+249950000004', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  const url = (branch: string, rest = '') => `/branches/${branch}/resources${rest}`;
  const audit = (action: string, entityId: string) => prisma.auditLog.count({ where: { action, entityId } });

  it('AC-1: the owner adds, edits, deactivates and reactivates a resource, each audited', async () => {
    const created = await as(tok.owner).post(url(ids.b1), { name: ' Studio A ', type: 'STUDIO', capacity: 25, notes: 'mirrors' }).expect(201);
    expect(created.body).toMatchObject({ branchId: ids.b1, name: 'Studio A', type: 'STUDIO', capacity: 25, notes: 'mirrors', isActive: true });
    ids.studio = created.body.id;
    expect(await audit('BRANCH_RESOURCE_CREATED', ids.studio)).toBe(1);

    const edited = await as(tok.owner).patch(url(ids.b1, `/${ids.studio}`), { capacity: 30, notes: null }).expect(200);
    expect(edited.body).toMatchObject({ name: 'Studio A', capacity: 30, notes: null });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'BRANCH_RESOURCE_UPDATED', entityId: ids.studio } });
    expect(log.data).toMatchObject({ before: { capacity: 25, notes: 'mirrors' }, after: { capacity: 30, notes: null } });

    expect((await as(tok.owner).post(url(ids.b1, `/${ids.studio}/deactivate`)).expect(200)).body.isActive).toBe(false);
    // Repeating is harmless and not audited twice.
    await as(tok.owner).post(url(ids.b1, `/${ids.studio}/deactivate`)).expect(200);
    expect(await audit('BRANCH_RESOURCE_DEACTIVATED', ids.studio)).toBe(1);
    expect((await as(tok.owner).post(url(ids.b1, `/${ids.studio}/reactivate`)).expect(200)).body.isActive).toBe(true);
    expect(await audit('BRANCH_RESOURCE_REACTIVATED', ids.studio)).toBe(1);
  });

  it('AC-2: a duplicate name in the same branch is refused; the same name elsewhere is fine', async () => {
    await as(tok.owner).post(url(ids.b1), { name: 'STUDIO a', type: 'ROOM', capacity: 2 }).expect(409);
    await as(tok.owner).post(url(ids.b2), { name: 'Studio A', type: 'STUDIO', capacity: 20 }).expect(201);
    const pool = await as(tok.owner).post(url(ids.b1), { name: 'Pool', type: 'POOL', capacity: 40 }).expect(201);
    await as(tok.owner).patch(url(ids.b1, `/${pool.body.id}`), { name: 'studio a' }).expect(409);
  });

  it('validates type, capacity and equipment rules', async () => {
    await as(tok.owner).post(url(ids.b1), { name: 'Garage', type: 'GARAGE', capacity: 2 }).expect(400);
    await as(tok.owner).post(url(ids.b1), { name: 'Court 1', type: 'COURT' }).expect(400);
    await as(tok.owner).post(url(ids.b1), { name: 'Court 1', type: 'COURT', capacity: 0 }).expect(400);
    await as(tok.owner).post(url(ids.b1), { name: 'Court 1', type: 'COURT', capacity: 501 }).expect(400);
    await as(tok.owner).post(url(ids.b1), { name: 'A', type: 'COURT', capacity: 4 }).expect(400);
    const rower = await as(tok.owner).post(url(ids.b1), { name: 'Rower 3', type: 'EQUIPMENT' }).expect(201);
    expect(rower.body.capacity).toBeNull();
    // Turning equipment into a room needs a capacity.
    await as(tok.owner).patch(url(ids.b1, `/${rower.body.id}`), { type: 'ROOM' }).expect(400);
  });

  it('AC-3: only branch.manage writes; staff of another branch cannot read; foreign ids are not found', async () => {
    await as(tok.manager).post(url(ids.b1), { name: 'Zone W', type: 'ZONE', capacity: 30 }).expect(403);
    await as(tok.rec1).post(url(ids.b1), { name: 'Zone W', type: 'ZONE', capacity: 30 }).expect(403);
    await as(tok.rec1).patch(url(ids.b1, `/${ids.studio}`), { capacity: 1 }).expect(403);
    await as(tok.rec2).get(url(ids.b1)).expect(403);
    await as(tok.owner).patch(url(ids.b2, `/${ids.studio}`), { capacity: 5 }).expect(404);
    await as(tok.owner).get(url('00000000-0000-4000-8000-000000000000')).expect(404);
  });

  it('AC-4: reception sees active resources; inactive only on request', async () => {
    await as(tok.owner).post(url(ids.b1, `/${ids.studio}/deactivate`)).expect(200);
    const active = await as(tok.rec1).get(url(ids.b1)).expect(200);
    expect(active.body.map((r: { name: string }) => r.name)).not.toContain('Studio A');
    expect(active.body.length).toBeGreaterThan(0);
    const all = await as(tok.rec1).get(url(ids.b1, '?includeInactive=true')).expect(200);
    expect(all.body.find((r: { id: string }) => r.id === ids.studio)).toMatchObject({ isActive: false });
  });

  it('the database rejects rows that bypass the API rules', async () => {
    await expect(prisma.$executeRawUnsafe(
      `INSERT INTO branch_resources (id, branch_id, name, name_key, type, capacity, updated_at) VALUES (gen_random_uuid(), '${ids.b1}', 'Bad', 'wrong-key', 'ROOM', 2, now())`,
    )).rejects.toThrow(/branch_resources_valid/);
  });
});
