import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// Settings (owner decision 2026-12-16): the club identity and colour style live in the database, so a change
// made on one device is what every staff member reads; only branding.manage may change them.
describe('club branding (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const get = (token: string) => http().get('/settings/branding').set('Authorization', `Bearer ${token}`);
  const put = (token: string, body: object) => http().put('/settings/branding').set('Authorization', `Bearer ${token}`).send(body);
  const logo = `data:image/png;base64,${'iVBORw0KGgo'.repeat(4)}AAAA`;
  const identity = { clubName: '  Optimum Gym  ', logo, primaryColor: '#2C888B', secondaryColor: '#f53433', accentMode: 'club' };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249900000701', [{ role: 'OWNER' }])).token;
    const branch = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'BRD1', name: 'Branding 1' }).expect(201)).body.id as string;
    tok.receptionist = (await staffWithToken(app, prisma, '+249900000702', [{ role: 'RECEPTIONIST', branchId: branch }])).token;
    tok.manager = (await staffWithToken(app, prisma, '+249900000703', [{ role: 'BRANCH_MANAGER', branchId: null }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts empty: no identity, and no club-wide colour style', async () => {
    const res = await get(tok.receptionist).expect(200);
    expect(res.body).toEqual({ identity: null, accentMode: null, updatedAt: null });
  });

  it('lets the owner save it, and every staff member reads the same identity', async () => {
    const saved = await put(tok.owner, identity).expect(200);
    expect(saved.body).toMatchObject({ identity: { name: 'Optimum Gym', logo, primary: '#2c888b', secondary: '#f53433' }, accentMode: 'club' });
    // Another person, on another device, reads what the owner saved.
    const seen = await get(tok.receptionist).expect(200);
    expect(seen.body).toEqual(saved.body);
    const audit = await prisma.auditLog.findMany({ where: { entity: 'club_branding' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.action).toBe('CLUB_BRANDING_UPDATED');
    expect(JSON.stringify(audit[0]?.data)).not.toContain('base64');
  });

  it('refuses a change from staff without branding.manage, and keeps the saved identity', async () => {
    await put(tok.receptionist, { ...identity, clubName: 'Other' }).expect(403);
    await put(tok.manager, { ...identity, clubName: 'Other' }).expect(403);
    expect((await get(tok.owner).expect(200)).body.identity.name).toBe('Optimum Gym');
  });

  it('lets a role the owner grants branding.manage change it', async () => {
    await http().put('/roles/BRANCH_MANAGER/permissions').set('Authorization', `Bearer ${tok.owner}`).set('Idempotency-Key', idem())
      .send({ changes: [{ permission: 'branding.manage', granted: true }], reason: 'The manager runs the brand' }).expect(200);
    await put(tok.manager, { ...identity, accentMode: 'liquid' }).expect(200);
    expect((await get(tok.receptionist).expect(200)).body.accentMode).toBe('liquid');
  });

  it('refuses bad colours, a script-capable logo, one colour alone and the club style without colours', async () => {
    await put(tok.owner, { ...identity, primaryColor: 'red' }).expect(400);
    await put(tok.owner, { ...identity, logo: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }).expect(400);
    await put(tok.owner, { ...identity, logo: `data:image/png;base64,${'A'.repeat(80_001)}` }).expect(400);
    await put(tok.owner, { ...identity, secondaryColor: null }).expect(400);
    await put(tok.owner, { primaryColor: null, secondaryColor: null, accentMode: 'club' }).expect(400);
    await put(tok.owner, { ...identity, accentMode: 'neon' }).expect(400);
  });

  it('refuses a save based on an older read, so a newer identity is never written over', async () => {
    const current = (await get(tok.owner).expect(200)).body as { updatedAt: string };
    await put(tok.owner, { ...identity, clubName: 'Stale', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' }).expect(409);
    await put(tok.owner, { ...identity, clubName: 'Stale', expectedUpdatedAt: null }).expect(409);
    expect((await get(tok.owner).expect(200)).body.identity.name).toBe('Optimum Gym');
    const fresh = await put(tok.owner, { ...identity, clubName: 'Optimum Gym', expectedUpdatedAt: current.updatedAt }).expect(200);
    // The same read cannot be used twice: the first save moved updatedAt on.
    await put(tok.owner, { ...identity, clubName: 'Second', expectedUpdatedAt: current.updatedAt }).expect(409);
    expect(fresh.body.updatedAt).not.toBe(current.updatedAt);
  });

  it('restores the default look when the owner clears it', async () => {
    const cleared = await put(tok.owner, { primaryColor: null, secondaryColor: null, accentMode: null }).expect(200);
    expect(cleared.body).toMatchObject({ identity: null, accentMode: null });
    const row = await prisma.clubBranding.findUnique({ where: { id: 1 } });
    expect(row).toMatchObject({ clubName: null, logo: null, primaryColor: null, secondaryColor: null, accentMode: null });
  });
});
