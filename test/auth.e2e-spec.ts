import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { hashRefreshToken } from '../src/auth/tokens.service';
import { hashPassword } from '../src/auth/password';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase } from './helpers';

// Tests run in order and share state. The login route allows 5 attempts per
// minute per IP, so this file makes exactly 5 and checks the 6th is refused.
describe('staff auth and branch scope (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const PASSWORD = 'correct-horse-battery';
  const ids = { b1: '', b2: '', owner: '', manager: '' };
  let ownerTokens: { accessToken: string; refreshToken: string };
  let managerAccess = '';
  let managerRefresh = '';

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const passwordHash = await hashPassword(PASSWORD);
    const [b1, b2] = await Promise.all([
      prisma.branch.create({ data: { code: 'KRT1', name: 'Khartoum 1' } }),
      prisma.branch.create({ data: { code: 'OMD1', name: 'Omdurman 1' } }),
    ]);
    ids.b1 = b1.id;
    ids.b2 = b2.id;
    const owner = await prisma.user.create({
      data: { phone: '+249900000001', email: 'owner@test.local', passwordHash, staffAssignments: { create: { role: 'OWNER' } } },
    });
    const manager = await prisma.user.create({
      data: { phone: '+249900000002', passwordHash, staffAssignments: { create: { role: 'BRANCH_MANAGER', branchId: b1.id } } },
    });
    ids.owner = owner.id;
    ids.manager = manager.id;
    await prisma.member.create({ data: { fullName: 'Manager Member Identity', phone: '+249900000002', homeBranchId: b1.id, userId: manager.id } });
    await prisma.user.create({
      data: { phone: '+249900000003', passwordHash, status: 'DISABLED', staffAssignments: { create: { role: 'RECEPTIONIST', branchId: b1.id } } },
    });
    await prisma.user.create({ data: { phone: '+249900000004', passwordHash } }); // no staff role
  });

  afterAll(async () => {
    await app.close();
  });

  it('login 1: owner by email (any case) gets a token pair', async () => {
    const res = await http().post('/auth/staff/login').send({ login: 'Owner@Test.Local', password: PASSWORD }).expect(200);
    expect(res.body).toEqual({
      accessToken: expect.any(String),
      accessTokenExpiresIn: 900,
      refreshToken: expect.any(String),
      refreshTokenExpiresAt: expect.any(String),
    });
    ownerTokens = res.body;
    const stored = await prisma.refreshToken.findMany({ where: { userId: ids.owner } });
    expect(stored).toHaveLength(1);
    expect(stored[0].tokenHash).not.toBe(ownerTokens.refreshToken); // only the hash is stored
  });

  it('login 2: wrong password -> 401 and an audit row without the password', async () => {
    await http().post('/auth/staff/login').send({ login: '+249900000001', password: 'wrong-password!' }).expect(401);
    const failed = await prisma.auditLog.findFirst({ where: { action: 'STAFF_LOGIN_FAILED', entityId: ids.owner } });
    expect(failed?.data).toMatchObject({ reason: 'bad_password' });
    expect(JSON.stringify(failed?.data)).not.toContain('wrong-password');
  });

  it('login 3: disabled staff -> 401', async () => {
    await http().post('/auth/staff/login').send({ login: '+249900000003', password: PASSWORD }).expect(401);
  });

  it('login 4: branch manager by phone with spaces -> 200', async () => {
    const res = await http().post('/auth/staff/login').send({ login: '+249 900 000 002', password: PASSWORD }).expect(200);
    managerAccess = res.body.accessToken;
    managerRefresh = res.body.refreshToken;
  });

  it('login 5: user without a staff role -> 401', async () => {
    await http().post('/auth/staff/login').send({ login: '+249900000004', password: PASSWORD }).expect(401);
  });

  it('login 6 within the minute -> 429', async () => {
    await http().post('/auth/staff/login').send({ login: 'owner@test.local', password: PASSWORD }).expect(429);
  });

  it('protected routes need a valid token', async () => {
    await http().get('/auth/me').expect(401);
    await http().get('/auth/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
    const forged = await new JwtService({ secret: 'some-other-secret-0123456789abcdef' }).signAsync(
      { sub: ids.owner },
      { audience: 'staff', expiresIn: 600 },
    );
    await http().get('/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
    const jwt = app.get(JwtService);
    const legacyStaffToken = await jwt.signAsync({ sub: ids.owner }, { audience: 'staff', expiresIn: 600 });
    await http().get('/auth/me').set('Authorization', `Bearer ${legacyStaffToken}`).expect(401);
    const legacyMemberToken = await jwt.signAsync({ sub: ids.manager }, { audience: 'member', expiresIn: 600 });
    await http().get('/member/me').set('Authorization', `Bearer ${legacyMemberToken}`).expect(401);
  });

  it('GET /auth/me returns roles and scope', async () => {
    const owner = await http().get('/auth/me').set('Authorization', `Bearer ${ownerTokens.accessToken}`).expect(200);
    expect(owner.body).toMatchObject({ id: ids.owner, roles: ['OWNER'], branchScope: { kind: 'all' } });
    const manager = await http().get('/auth/me').set('Authorization', `Bearer ${managerAccess}`).expect(200);
    expect(manager.body).toMatchObject({ roles: ['BRANCH_MANAGER'], branchScope: { kind: 'some', branchIds: [ids.b1] } });
  });

  it('GET /branches: owner sees both, manager sees only own branch', async () => {
    const owner = await http().get('/branches').set('Authorization', `Bearer ${ownerTokens.accessToken}`).expect(200);
    expect(owner.body.map((b: { code: string }) => b.code)).toEqual(['KRT1', 'OMD1']);
    const manager = await http().get('/branches').set('Authorization', `Bearer ${managerAccess}`).expect(200);
    expect(manager.body.map((b: { id: string }) => b.id)).toEqual([ids.b1]);
  });

  it('rejects unknown fields in a body -> 400', async () => {
    await http().post('/auth/refresh').send({ refreshToken: ownerTokens.refreshToken, role: 'OWNER' }).expect(400);
  });

  it('returns a stable error envelope with the request correlation id', async () => {
    const requestId = 'api-error-test-123';
    const unauthorized = await http()
      .get('/auth/me')
      .set('X-Request-Id', requestId)
      .expect(401);
    expect(unauthorized.headers['x-request-id']).toBe(requestId);
    expect(unauthorized.body).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Unauthorized',
      error: 'Unauthorized',
      path: '/auth/me',
      method: 'GET',
      requestId,
    });
    expect(Number.isNaN(Date.parse(unauthorized.body.timestamp))).toBe(false);

    const validation = await http()
      .post('/auth/refresh')
      .set('X-Request-Id', 'api-validation-123')
      .send({ refreshToken: ownerTokens.refreshToken, role: 'OWNER' })
      .expect(400);
    expect(validation.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(validation.body.message)).toBe(true);
    expect(validation.body.details).toEqual(validation.body.message);
    expect(validation.body.requestId).toBe('api-validation-123');
  });

  it('refresh rotates; reusing a spent token revokes the whole session', async () => {
    const first = await http().post('/auth/refresh').send({ refreshToken: ownerTokens.refreshToken }).expect(200);
    expect(first.body.refreshToken).not.toBe(ownerTokens.refreshToken);

    await http().post('/auth/refresh').send({ refreshToken: ownerTokens.refreshToken }).expect(401); // reuse
    await http().post('/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401); // family revoked
    expect(await prisma.auditLog.count({ where: { action: 'REFRESH_TOKEN_REUSED', entityId: ids.owner } })).toBe(1);
  });

  it('logout ends the session; unknown tokens still get 204', async () => {
    await http().post('/auth/logout').send({ refreshToken: managerRefresh }).expect(204);
    await http().post('/auth/refresh').send({ refreshToken: managerRefresh }).expect(401);
    expect(await prisma.refreshToken.count({ where: { userId: ids.manager, revokedAt: null } })).toBe(0);
    await http().post('/auth/logout').send({ refreshToken: 'unknown-token-value-xxxxxxxx' }).expect(204);
  });

  it('rejects expired refresh tokens and refresh-token audience confusion without mutation', async () => {
    const wrongAudienceToken = 'staff-refresh-token-for-member-audience-check-0001';
    const wrongAudience = await prisma.refreshToken.create({
      data: {
        userId: ids.owner,
        audience: 'STAFF',
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(wrongAudienceToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await http().post('/member/auth/refresh').send({ refreshToken: wrongAudienceToken }).expect(401);
    const unchangedAudience = await prisma.refreshToken.findUniqueOrThrow({ where: { id: wrongAudience.id } });
    expect(unchangedAudience.rotatedAt).toBeNull();
    expect(unchangedAudience.revokedAt).toBeNull();

    const expiredToken = 'expired-staff-refresh-token-for-expiry-check-0001';
    const expired = await prisma.refreshToken.create({
      data: {
        userId: ids.owner,
        audience: 'STAFF',
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(expiredToken),
        expiresAt: new Date(Date.now() - 1_000),
      },
    });
    await http().post('/auth/refresh').send({ refreshToken: expiredToken }).expect(401);
    const unchangedExpired = await prisma.refreshToken.findUniqueOrThrow({ where: { id: expired.id } });
    expect(unchangedExpired.rotatedAt).toBeNull();
    expect(unchangedExpired.revokedAt).toBeNull();
  });

  it('allows only one concurrent refresh rotation and revokes the family on replay', async () => {
    const rawToken = 'concurrent-staff-refresh-token-for-race-test-0001';
    const familyId = randomUUID();
    await prisma.refreshToken.create({
      data: {
        userId: ids.owner,
        audience: 'STAFF',
        familyId,
        tokenHash: hashRefreshToken(rawToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const responses = await Promise.all([
      http().post('/auth/refresh').send({ refreshToken: rawToken }),
      http().post('/auth/refresh').send({ refreshToken: rawToken }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 401]);
    const winner = responses.find((response) => response.status === 200);
    expect(winner?.body.refreshToken).toEqual(expect.any(String));
    await http().post('/auth/refresh').send({ refreshToken: winner?.body.refreshToken }).expect(401);
    expect(await prisma.refreshToken.count({ where: { familyId, revokedAt: null } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'REFRESH_TOKEN_REUSED', entityId: ids.owner } })).toBeGreaterThanOrEqual(2);
  });

  it('disabling a user blocks their existing access token at once', async () => {
    await http().get('/auth/me').set('Authorization', `Bearer ${managerAccess}`).expect(200);
    await prisma.user.update({ where: { id: ids.manager }, data: { status: 'DISABLED' } });
    await http().get('/auth/me').set('Authorization', `Bearer ${managerAccess}`).expect(401);
  });

  it('removing all assignments blocks the token too', async () => {
    await prisma.staffAssignment.deleteMany({ where: { userId: ids.owner } });
    await http().get('/auth/me').set('Authorization', `Bearer ${ownerTokens.accessToken}`).expect(401);
  });

  it('upgrades an old-parameter password hash on login without ending sessions', async () => {
    // Hash written by the first release: scrypt N=2^14, r=8, p=1.
    const salt = randomBytes(16);
    const legacy = ['scrypt', 16384, 8, 1, salt.toString('base64'), scryptSync(PASSWORD, salt, 64, { N: 16384, r: 8, p: 1 }).toString('base64')].join('$');
    const user = await prisma.user.create({
      data: { phone: '+249900000077', passwordHash: legacy, staffAssignments: { create: { role: 'RECEPTIONIST', branchId: ids.b1 } } },
    });
    const ip = '10.77.0.1';
    const first = await http().post('/auth/staff/login').set('X-Forwarded-For', ip).send({ login: '+249900000077', password: PASSWORD }).expect(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true, sessionVersion: true } });
    expect(after.passwordHash?.startsWith('scrypt$16384$8$5$')).toBe(true);
    expect(after.passwordHash).not.toBe(legacy);
    await http().get('/auth/me').set('Authorization', `Bearer ${first.body.accessToken}`).expect(200);
    await http().post('/auth/staff/login').set('X-Forwarded-For', ip).send({ login: '+249900000077', password: PASSWORD }).expect(200);
    await http().post('/auth/staff/login').set('X-Forwarded-For', ip).send({ login: '+249900000077', password: 'wrong-password-123' }).expect(401);
    const final = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true, sessionVersion: true } });
    expect(final.passwordHash).toBe(after.passwordHash);
    expect(final.sessionVersion).toBe(after.sessionVersion);
  });
});
