import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../src/audit/audit.service';
import { OutboxService } from '../src/events/outbox.service';
import { hashRefreshToken } from '../src/auth/tokens.service';
import { hashPassword } from '../src/auth/password';
import { MemoryOtpSender, OTP_SENDER } from '../src/member-app/otp-sender';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, PASSWORD, resetDatabase, staffWithToken } from './helpers';

describe('audit and mutation atomicity (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let audit: AuditService;
  let ownerToken = '';
  let ownerUserId = '';
  let branchId = '';

  const http = () => request(app.getHttpServer());
  const as = (token = ownerToken) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  async function expectAuditFailureRollback(action: () => Promise<unknown>) {
    const spy = jest.spyOn(audit, 'record').mockRejectedValueOnce(new Error('audit store unavailable'));
    try {
      await action();
    } finally {
      spy.mockRestore();
    }
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    audit = app.get(AuditService);
    const owner = await staffWithToken(app, prisma, '+249900000001', [{ role: 'OWNER' }]);
    ownerToken = owner.token;
    ownerUserId = owner.userId;
    const branch = await prisma.branch.create({ data: { code: 'AUD1', name: 'Audit test branch' } });
    branchId = branch.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rolls back branch creation when its audit row cannot be written', async () => {
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/branches', { code: 'AUD2', name: 'Must roll back' });
      expect(response.status).toBe(500);
    });
    expect(await prisma.branch.count({ where: { code: 'AUD2' } })).toBe(0);
  });

  it('rolls back staff account and assignments when the audit write fails', async () => {
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/staff', {
        fullName: 'Rollback Staff',
        phone: '+249911000001',
        password: PASSWORD,
        assignments: [{ role: 'RECEPTIONIST', branchId }],
      });
      expect(response.status).toBe(500);
    });
    expect(await prisma.user.count({ where: { phone: '+249911000001' } })).toBe(0);
  });

  it('rolls back member creation and its outbox event when the audit write fails', async () => {
    const beforeEvents = await prisma.outboxEvent.count({ where: { eventType: 'member.created' } });
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/members', {
        fullName: 'Rollback Member',
        phone: '+249912000001',
        homeBranchId: branchId,
      });
      expect(response.status).toBe(500);
    });
    expect(await prisma.member.count({ where: { phone: '+249912000001' } })).toBe(0);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'member.created' } })).toBe(beforeEvents);
  });

  it('writes the member event and audit row in the same successful transaction', async () => {
    const response = await as().post('/members', {
      fullName: 'Outbox Atomicity', phone: '+249912000099', homeBranchId: branchId,
    }).expect(201);
    const event = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'member.created', aggregateId: response.body.id },
    });
    expect(event.aggregateVersion).toBe(1);
    expect(event.branchId).toBe(branchId);
    expect(event.payload).toMatchObject({ memberId: response.body.id, branchId });
    expect(event.status).toBe('PENDING');
    const auditRow = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'MEMBER_CREATED', entityId: response.body.id },
    });
    expect(auditRow.branchId).toBe(branchId);
  });

  it('claims events with a fenced lease and processes a consumer only once', async () => {
    const member = await as().post('/members', {
      fullName: 'Outbox Delivery Test', phone: '+249912000098', homeBranchId: branchId,
    }).expect(201);
    const event = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'member.created', aggregateId: member.body.id },
    });
    const outbox = app.get(OutboxService);
    const claimed = await outbox.claimBatch('e2e-worker', 100, 30, ['member.created']);
    const claim = claimed.find((item) => item.id === event.id);
    expect(claim?.leaseToken).toMatch(/^e2e-worker:/);
    expect(await outbox.markDelivered(event.id, claim!.leaseToken)).toBe(true);
    expect(await outbox.markDelivered(event.id, claim!.leaseToken)).toBe(false);

    let handled = 0;
    const first = await outbox.processOnce('e2e.projection', event.id, async () => ++handled);
    const duplicate = await outbox.processOnce('e2e.projection', event.id, async () => ++handled);
    expect(first).toMatchObject({ duplicate: false, result: 1 });
    expect(duplicate).toEqual({ duplicate: true });
    expect(handled).toBe(1);
  });

  it('persists staff creation and assignment-change events with their audit transactions', async () => {
    const created = await as().post('/staff', {
      fullName: 'Outbox Staff', phone: '+249912000097', password: 'Temporary-Event-123',
      assignments: [{ role: 'RECEPTIONIST', branchId }],
    }).expect(201);
    const createdEvent = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'identity.staff.created', aggregateId: created.body.id },
    });
    expect(createdEvent.payload).toMatchObject({ userId: created.body.id, branchIds: [branchId] });

    await as().put(`/staff/${created.body.id}/assignments`, {
      assignments: [{ role: 'TRAINER', branchId }],
    }).expect(200);
    const changedEvent = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'identity.staff.assignments_changed', aggregateId: created.body.id },
    });
    expect(changedEvent.payload).toMatchObject({
      userId: created.body.id,
      addedAssignments: [{ role: 'TRAINER', branchId }],
      removedAssignments: [{ role: 'RECEPTIONIST', branchId }],
    });
  });

  it('rolls back plan creation when the audit write fails', async () => {
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/plans', {
        name: 'Rollback Plan',
        durationDays: 30,
        price: '15000.00',
        access: 'HOME_BRANCH',
        branchId,
      });
      expect(response.status).toBe(500);
    });
    expect(await prisma.plan.count({ where: { name: 'Rollback Plan' } })).toBe(0);
  });

  it('rolls back lead creation and follow-up state when the audit write fails', async () => {
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/leads', {
        branchId,
        fullName: 'Rollback Lead',
        phone: '+249913000001',
      });
      expect(response.status).toBe(500);
    });
    expect(await prisma.lead.count({ where: { phone: '+249913000001' } })).toBe(0);

    const lead = await as().post('/leads', {
      branchId,
      fullName: 'Follow-up Rollback',
      phone: '+249913000002',
    });
    expect(lead.status).toBe(201);
    await expectAuditFailureRollback(async () => {
      const response = await as().post(`/leads/${lead.body.id}/follow-ups`, { note: 'Audit failure test' });
      expect(response.status).toBe(500);
    });
    expect(await prisma.leadFollowUp.count({ where: { leadId: lead.body.id } })).toBe(0);
    const unchanged = await prisma.lead.findUniqueOrThrow({ where: { id: lead.body.id } });
    expect(unchanged.status).toBe('NEW');
  });

  it('rolls back opening a cash session when the audit write fails', async () => {
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/cash-sessions/open', { branchId, openingFloat: '1000.00' });
      expect(response.status).toBe(500);
    });
    expect(await prisma.cashSession.count({ where: { branchId, closedAt: null } })).toBe(0);
  });

  it('rolls back OTP consumption, member identity linking and token issuance when login audit fails', async () => {
    const phone = '+249914000020';
    const member = await prisma.member.create({ data: { fullName: 'OTP Atomicity', phone, homeBranchId: branchId } });
    const sender = app.get(OTP_SENDER) as MemoryOtpSender;
    await http().post('/member/auth/otp/request').send({ phone }).expect(202);
    const code = sender.sent.get(phone);
    expect(code).toMatch(/^\d{6}$/);
    await expectAuditFailureRollback(async () => {
      const response = await http().post('/member/auth/otp/verify').send({ phone, code });
      expect(response.status).toBe(500);
    });
    const unchangedMember = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
    expect(unchangedMember.userId).toBeNull();
    const challenge = await prisma.otpChallenge.findFirstOrThrow({ where: { phone }, orderBy: { createdAt: 'desc' } });
    expect(challenge.consumedAt).toBeNull();
    expect(await prisma.user.count({ where: { phone } })).toBe(0);
    const successfulLogin = await http().post('/member/auth/otp/verify').send({ phone, code }).expect(200);
    expect(successfulLogin.body.accessToken).toBeTruthy();
    const loginAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_LOGIN_SUCCEEDED', entityId: member.id } });
    expect(loginAudit.actorRoles).toEqual(['MEMBER']);
    expect(loginAudit.branchId).toBe(branchId);
  });

  it('rolls back a successful staff login when its audit write fails', async () => {
    const phone = '+249911000020';
    const user = await prisma.user.create({
      data: {
        phone,
        fullName: 'Login Atomicity',
        passwordHash: await hashPassword(PASSWORD),
        staffAssignments: { create: { role: 'RECEPTIONIST', branchId } },
      },
    });
    await expectAuditFailureRollback(async () => {
      const response = await http().post('/auth/staff/login').send({ login: phone, password: PASSWORD });
      expect(response.status).toBe(500);
    });
    const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(unchanged.lastLoginAt).toBeNull();
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0);
    await http().post('/auth/staff/login').send({ login: phone, password: PASSWORD }).expect(200);
    const loginAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'STAFF_LOGIN_SUCCEEDED', entityId: user.id } });
    expect(loginAudit.actorRoles).toEqual(['RECEPTIONIST']);
    expect(loginAudit.branchId).toBe(branchId);
  });

  it('rolls back password change and session revocation when the audit write fails', async () => {
    const session = await prisma.refreshToken.create({
      data: {
        userId: ownerUserId,
        audience: 'STAFF',
        familyId: randomUUID(),
        tokenHash: hashRefreshToken('password-change-atomicity-token'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const before = await prisma.user.findUniqueOrThrow({ where: { id: ownerUserId }, select: { passwordHash: true } });
    await expectAuditFailureRollback(async () => {
      const response = await as().post('/auth/password', { currentPassword: PASSWORD, newPassword: 'new-correct-horse-battery' });
      expect(response.status).toBe(500);
    });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: ownerUserId }, select: { passwordHash: true } });
    expect(after.passwordHash).toBe(before.passwordHash);
    const unchangedSession = await prisma.refreshToken.findUniqueOrThrow({ where: { id: session.id } });
    expect(unchangedSession.revokedAt).toBeNull();
  });

  it('rolls back logout revocation when the audit write fails', async () => {
    const rawToken = 'logout-atomicity-token-value';
    const session = await prisma.refreshToken.create({
      data: {
        userId: ownerUserId,
        audience: 'STAFF',
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(rawToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await expectAuditFailureRollback(async () => {
      const response = await http().post('/auth/logout').send({ refreshToken: rawToken });
      expect(response.status).toBe(500);
    });
    const unchangedSession = await prisma.refreshToken.findUniqueOrThrow({ where: { id: session.id } });
    expect(unchangedSession.revokedAt).toBeNull();
    await http().post('/auth/logout').send({ refreshToken: rawToken }).expect(204);
    const logoutAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'STAFF_LOGOUT', entityId: ownerUserId } });
    expect(logoutAudit.actorRoles).toEqual(['OWNER']);
  });

  it('rolls back staff disable and session revocation when the audit write fails', async () => {
    const staff = await staffWithToken(app, prisma, '+249911000010', [{ role: 'RECEPTIONIST', branchId }]);
    const activeSession = await prisma.refreshToken.create({
      data: {
        userId: staff.userId,
        audience: 'STAFF',
        familyId: randomUUID(),
        tokenHash: 'audit-atomicity-token-hash',
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await expectAuditFailureRollback(async () => {
      const response = await as().post(`/staff/${staff.userId}/disable`);
      expect(response.status).toBe(500);
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: staff.userId } });
    expect(user.status).toBe('ACTIVE');
    const session = await prisma.refreshToken.findUniqueOrThrow({ where: { id: activeSession.id } });
    expect(session.revokedAt).toBeNull();
  });
});
