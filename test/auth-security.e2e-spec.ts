import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { hashRefreshToken } from '../src/auth/tokens.service';
import { hashPassword } from '../src/auth/password';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase } from './helpers';

describe('forced staff password change and immediate session revocation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken = '';
  let managerId = '';
  let branchId = '';
  let oldAccessToken = '';
  let oldMemberAccessToken = '';

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const branch = await prisma.branch.create({ data: { code: 'SEC4', name: 'Security test branch' } });
    branchId = branch.id;
    const initialPassword = 'initial-password-123';
    const passwordHash = await hashPassword(initialPassword);
    const owner = await prisma.user.create({
      data: { phone: '+249900004001', passwordHash, staffAssignments: { create: { role: 'OWNER' } } },
    });
    const manager = await prisma.user.create({
      data: { phone: '+249900004002', passwordHash, staffAssignments: { create: { role: 'BRANCH_MANAGER', branchId } } },
    });
    managerId = manager.id;
    const jwt = app.get(JwtService);
    ownerToken = await jwt.signAsync({ sub: owner.id, sv: 0 }, { audience: 'staff', expiresIn: 900 });
    await prisma.member.create({ data: { fullName: 'Staff Member Identity', phone: '+249900004002', homeBranchId: branchId, userId: manager.id } });
    oldMemberAccessToken = await jwt.signAsync({ sub: manager.id, sv: 0 }, { audience: 'member', expiresIn: 900 });
    const initialLogin = await http().post('/auth/staff/login').send({ login: '+249900004002', password: initialPassword }).expect(200);
    oldAccessToken = initialLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires newly created staff accounts to change their initial password', async () => {
    const phone = '+249900004003';
    const initialPassword = 'first-login-password-123';
    const permanentPassword = 'first-login-permanent-123';
    const created = await http().post('/staff').set(bearer(ownerToken)).send({
      fullName: 'First Login Staff',
      phone,
      password: initialPassword,
      assignments: [{ role: 'RECEPTIONIST', branchId }],
    }).expect(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(user.mustChangePassword).toBe(true);

    const login = await http().post('/auth/staff/login').send({ login: phone, password: initialPassword }).expect(200);
    const me = await http().get('/auth/me').set(bearer(login.body.accessToken)).expect(200);
    expect(me.body.mustChangePassword).toBe(true);
    await http().get('/branches').set(bearer(login.body.accessToken)).expect(403);
    await http().post('/auth/password').set(bearer(login.body.accessToken)).send({
      currentPassword: initialPassword,
      newPassword: permanentPassword,
    }).expect(204);
    await http().get('/auth/me').set(bearer(login.body.accessToken)).expect(401);

    const permanentLogin = await http().post('/auth/staff/login').send({ login: phone, password: permanentPassword }).expect(200);
    const finalMe = await http().get('/auth/me').set(bearer(permanentLogin.body.accessToken)).expect(200);
    expect(finalMe.body.mustChangePassword).toBe(false);
  });

  it('requires an admin-reset password to be changed before accessing staff routes and revokes old access/refresh tokens', async () => {
    const temporaryPassword = 'temporary-password-123';
    const permanentPassword = 'permanent-password-123';

    await http().post(`/staff/${managerId}/password`).set(bearer(ownerToken)).send({ password: temporaryPassword }).expect(200);
    const resetUser = await prisma.user.findUniqueOrThrow({ where: { id: managerId } });
    expect(resetUser.mustChangePassword).toBe(true);
    expect(resetUser.sessionVersion).toBe(1);

    await http().get('/auth/me').set(bearer(oldAccessToken)).expect(401);
    await http().get('/member/me').set(bearer(oldMemberAccessToken)).expect(401);

    const temporaryLogin = await http().post('/auth/staff/login').send({ login: '+249900004002', password: temporaryPassword }).expect(200);
    const temporaryAccess = temporaryLogin.body.accessToken as string;
    const temporaryRefresh = temporaryLogin.body.refreshToken as string;
    const memberRefreshRaw = 'active-member-refresh-for-password-change-test-0001';
    const memberRefresh = await prisma.refreshToken.create({
      data: {
        userId: managerId,
        audience: 'MEMBER',
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(memberRefreshRaw),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const me = await http().get('/auth/me').set(bearer(temporaryAccess)).expect(200);
    expect(me.body.mustChangePassword).toBe(true);
    await http().get('/branches').set(bearer(temporaryAccess)).expect(403);

    await http().post('/auth/password').set(bearer(temporaryAccess)).send({
      currentPassword: temporaryPassword,
      newPassword: permanentPassword,
    }).expect(204);

    const changedUser = await prisma.user.findUniqueOrThrow({ where: { id: managerId } });
    expect(changedUser.mustChangePassword).toBe(false);
    expect(changedUser.sessionVersion).toBe(2);
    await http().get('/auth/me').set(bearer(temporaryAccess)).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: temporaryRefresh }).expect(401);
    await http().post('/member/auth/refresh').send({ refreshToken: memberRefreshRaw }).expect(401);
    const revokedMemberRefresh = await prisma.refreshToken.findUniqueOrThrow({ where: { id: memberRefresh.id } });
    expect(revokedMemberRefresh.revokedAt).not.toBeNull();

    const permanentLogin = await http().post('/auth/staff/login').send({ login: '+249900004002', password: permanentPassword }).expect(200);
    const finalMe = await http().get('/auth/me').set(bearer(permanentLogin.body.accessToken)).expect(200);
    expect(finalMe.body.mustChangePassword).toBe(false);
    expect(finalMe.body.roles).toEqual(['BRANCH_MANAGER']);
    await http().get('/branches').set(bearer(permanentLogin.body.accessToken)).expect(200);

    // A role/branch assignment change must invalidate the current access token and refresh family.
    await http().put(`/staff/${managerId}/assignments`).set(bearer(ownerToken)).send({
      assignments: [{ role: 'BRANCH_MANAGER', branchId }],
    }).expect(200);
    await http().get('/auth/me').set(bearer(permanentLogin.body.accessToken)).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: permanentLogin.body.refreshToken }).expect(401);

    const afterRoleChange = await http().post('/auth/staff/login').set('X-Forwarded-For', '203.0.113.52').send({ login: '+249900004002', password: permanentPassword }).expect(200);
    await http().post(`/staff/${managerId}/disable`).set(bearer(ownerToken)).expect(200);
    await http().post(`/staff/${managerId}/enable`).set(bearer(ownerToken)).expect(200);
    await http().get('/auth/me').set(bearer(afterRoleChange.body.accessToken)).expect(401);
    await http().post('/auth/refresh').send({ refreshToken: afterRoleChange.body.refreshToken }).expect(401);

    const resetAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'STAFF_PASSWORD_RESET', entityId: managerId } });
    expect(JSON.stringify(resetAudit.data)).not.toContain(temporaryPassword);
    expect(JSON.stringify(resetAudit.data)).not.toContain(permanentPassword);
  });
});
