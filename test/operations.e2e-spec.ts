import type { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { addDays, todayIn, toDbDate } from '../src/common/dates';
import { APP_ENV } from '../src/config/env.module';
import type { AppEnv } from '../src/config/env';
import { deriveQrKey, issueQr, QR_TTL_SECONDS } from '../src/attendance/qr';
import { MemoryOtpSender, OTP_SENDER } from '../src/member-app/otp-sender';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, PASSWORD, resetDatabase, staffWithToken } from './helpers';

// End-to-end flow of a working day across two branches. Tests run in order and share state.
describe('gym operations (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
    patch: (url: string, body: object) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  const ids: Record<string, string> = {};
  const tok: Record<string, string> = {};
  let today = '';

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    today = todayIn('Africa/Khartoum');
    const owner = await staffWithToken(app, prisma, '+249900000001', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    const b1 = await as(tok.owner).post('/branches', { code: 'KRT1', name: 'الخرطوم 1' }).expect(201);
    const b2 = await as(tok.owner).post('/branches', { code: 'OMD1', name: 'أم درمان 1' }).expect(201);
    ids.b1 = b1.body.id;
    ids.b2 = b2.body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249900000002', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.rec1 = (await staffWithToken(app, prisma, '+249900000003', [{ role: 'RECEPTIONIST', branchId: ids.b1 }])).token;
    tok.rec2 = (await staffWithToken(app, prisma, '+249900000004', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).token;
    tok.accountant = (await staffWithToken(app, prisma, '+249900000005', [{ role: 'ACCOUNTANT', branchId: null }])).token;
    tok.accountant1 = (await staffWithToken(app, prisma, '+249900000009', [{ role: 'ACCOUNTANT', branchId: ids.b1 }])).token;
    tok.accountant2 = (await staffWithToken(app, prisma, '+249900000008', [{ role: 'ACCOUNTANT', branchId: ids.b2 }])).token;
    tok.kiosk1 = (await staffWithToken(app, prisma, '+249900000006', [{ role: 'KIOSK', branchId: ids.b1 }])).token;
    tok.trainer1 = (await staffWithToken(app, prisma, '+249900000007', [{ role: 'TRAINER', branchId: ids.b1 }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('branches and staff', () => {
    it('only the owner manages branches; currency and time zone are fixed', async () => {
      await as(tok.manager).post('/branches', { code: 'BHR1', name: 'Bahri' }).expect(403);
      await as(tok.owner).post('/branches', { code: 'KRT1', name: 'dup' }).expect(409);
      await as(tok.owner).post('/branches', { code: 'BAD1', name: 'Bad tz', timezone: 'Mars/Olympus' }).expect(400);
      await as(tok.owner).patch(`/branches/${ids.b2}`, { currency: 'USD' }).expect(400);
      await as(tok.manager).patch(`/branches/${ids.b2}`, { name: 'Unauthorized' }).expect(403);
      const disabled = await as(tok.owner).patch(`/branches/${ids.b2}`, {
        name: 'فرع أم درمان المعدّل', address: 'شارع النيل', phone: '+249900000099', isActive: false,
      }).expect(200);
      expect(disabled.body).toMatchObject({
        name: 'فرع أم درمان المعدّل', address: 'شارع النيل', phone: '+249900000099', isActive: false,
        currency: 'SDG', timezone: 'Africa/Khartoum',
      });
      const createdBranchEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'organization.branch.created', aggregateId: ids.b1 },
      });
      expect(createdBranchEvent.payload).toMatchObject({ branchId: ids.b1, code: 'KRT1', currency: 'SDG' });
      const updatedBranchEvents = await prisma.outboxEvent.findMany({
        where: { eventType: 'organization.branch.updated', aggregateId: ids.b2 },
        orderBy: { aggregateVersion: 'asc' },
      });
      expect(updatedBranchEvents.length).toBeGreaterThan(0);
      expect(updatedBranchEvents[0].payload).toMatchObject({
        branchId: ids.b2, changedFieldNames: expect.arrayContaining(['name', 'address', 'phone', 'isActive']),
      });
      expect(JSON.stringify(updatedBranchEvents[0].payload)).not.toContain('+249900000099');
      const activeBranches = await as(tok.owner).get('/branches').expect(200);
      expect(activeBranches.body.some((b: { id: string }) => b.id === ids.b2)).toBe(false);
      const allBranches = await as(tok.owner).get('/branches?includeInactive=true').expect(200);
      expect(allBranches.body.find((b: { id: string }) => b.id === ids.b2).isActive).toBe(false);
      await as(tok.owner).patch(`/branches/${ids.b2}`, { isActive: true }).expect(200);
      const res = await as(tok.manager).get('/branches').expect(200);
      expect(res.body.map((b: { code: string }) => b.code)).toEqual(['KRT1']);
    });

    it('a manager hires reception staff for own branch only', async () => {
      const ok = await as(tok.manager)
        .post('/staff', { fullName: 'موظف استقبال', phone: '+249911000001', password: PASSWORD, assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }] })
        .expect(201);
      ids.newRec = ok.body.id;
      const staffCreatedEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'identity.staff.created', aggregateId: ids.newRec },
      });
      expect(staffCreatedEvent.payload).toMatchObject({
        userId: ids.newRec,
        assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }],
        branchIds: [ids.b1],
      });
      expect(JSON.stringify(staffCreatedEvent.payload)).not.toContain('+249911000001');
      expect(JSON.stringify(staffCreatedEvent.payload)).not.toContain('موظف استقبال');
      await as(tok.manager)
        .post('/staff', { fullName: 'Test Name', phone: '+249911000002', password: PASSWORD, assignments: [{ role: 'ACCOUNTANT', branchId: ids.b1 }] })
        .expect(403);
      await as(tok.manager)
        .post('/staff', { fullName: 'Test Name', phone: '+249911000003', password: PASSWORD, assignments: [{ role: 'RECEPTIONIST', branchId: ids.b2 }] })
        .expect(403);
      await as(tok.rec1).get('/staff').expect(403);
      const list = await as(tok.manager).get('/staff').expect(200);
      expect(list.body.every((u: { staffAssignments: { branchId: string | null }[] }) => u.staffAssignments.some((a) => a.branchId === ids.b1))).toBe(true);
    });

    it('does not reveal staff assignments outside the manager branch scope', async () => {
      const crossBranch = await as(tok.owner).post('/staff', {
        fullName: 'موظف متعدد الفروع',
        phone: '+249911000004',
        password: PASSWORD,
        assignments: [
          { role: 'RECEPTIONIST', branchId: ids.b1 },
          { role: 'RECEPTIONIST', branchId: ids.b2 },
        ],
      }).expect(201);
      const updated = await as(tok.owner).put(`/staff/${crossBranch.body.id}/assignments`, {
        assignments: [
          { role: 'RECEPTIONIST', branchId: ids.b1 },
          { role: 'TRAINER', branchId: ids.b2 },
        ],
      }).expect(200);
      expect(updated.body.staffAssignments.map((assignment: { role: string; branchId: string }) => [assignment.role, assignment.branchId])).toEqual([
        ['RECEPTIONIST', ids.b1],
        ['TRAINER', ids.b2],
      ]);
      const assignmentsEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'identity.staff.assignments_changed', aggregateId: crossBranch.body.id },
      });
      expect(assignmentsEvent.payload).toMatchObject({
        userId: crossBranch.body.id,
        addedAssignments: [{ role: 'TRAINER', branchId: ids.b2 }],
        removedAssignments: [{ role: 'RECEPTIONIST', branchId: ids.b2 }],
      });
      const list = await as(tok.manager).get('/staff').expect(200);
      const visible = list.body.find((user: { id: string }) => user.id === crossBranch.body.id);
      expect(visible).toBeDefined();
      expect(visible.staffAssignments.map((assignment: { branchId: string }) => assignment.branchId)).toEqual([ids.b1]);
      await as(tok.manager).put(`/staff/${crossBranch.body.id}/assignments`, {
        assignments: [
          { role: 'RECEPTIONIST', branchId: ids.b1 },
          { role: 'RECEPTIONIST', branchId: ids.b2 },
        ],
      }).expect(404);
    });

    it('disabling staff stops their login; the owner cannot be locked out', async () => {
      await as(tok.manager).post(`/staff/${ids.newRec}/disable`).expect(200);
      await http().post('/auth/staff/login').set('X-Forwarded-For', '10.9.9.9').send({ login: '+249911000001', password: PASSWORD }).expect(401);
      await as(tok.manager).post(`/staff/${ids.owner}/disable`).expect(404); // outside a manager's reach
      await as(tok.owner).post(`/staff/${ids.owner}/disable`).expect(403); // not yourself
    });

    it('staff profiles are edited within reach; phones and emails stay unique', async () => {
      const res = await as(tok.manager).patch(`/staff/${ids.newRec}`, { fullName: 'اسم جديد', phone: '+249911000010', email: 'Rec@Example.com' }).expect(200);
      expect(res.body).toMatchObject({ fullName: 'اسم جديد', phone: '+249911000010', email: 'rec@example.com' });
      await as(tok.manager).patch(`/staff/${ids.newRec}`, { phone: '+249900000003' }).expect(409); // another user's phone
      await as(tok.manager).patch(`/staff/${ids.newRec}`, { phone: '0911000010' }).expect(400); // not international
      const cleared = await as(tok.manager).patch(`/staff/${ids.newRec}`, { email: null }).expect(200);
      expect(cleared.body.email).toBeNull();
      await as(tok.manager).patch(`/staff/${ids.owner}`, { fullName: 'Taken Over' }).expect(404); // outside a manager's reach
      await as(tok.rec1).patch(`/staff/${ids.newRec}`, { fullName: 'Test Name' }).expect(403); // no staff.manage
      const own = await as(tok.owner).patch('/staff/me', { fullName: 'المالك' }).expect(200);
      expect(own.body.fullName).toBe('المالك');
      await as(tok.owner).patch(`/staff/${ids.owner}`, { fullName: 'مسار إداري' }).expect(403);
      const audit = await prisma.auditLog.findFirst({ where: { action: 'STAFF_UPDATED', entityId: ids.newRec }, orderBy: { createdAt: 'desc' } });
      expect(audit?.data).toEqual({ before: { email: 'rec@example.com' }, after: { email: null } });
      const profileEvents = await prisma.outboxEvent.findMany({
        where: { eventType: 'identity.staff.profile_updated', aggregateId: ids.newRec },
        orderBy: { aggregateVersion: 'asc' },
      });
      expect(profileEvents).toHaveLength(2);
      expect(profileEvents[0].payload).toMatchObject({
        userId: ids.newRec, changedFieldNames: expect.arrayContaining(['fullName', 'phone', 'email']),
      });
      expect(profileEvents[1].payload).toMatchObject({ userId: ids.newRec, changedFieldNames: ['email'] });
      const serializedProfileEvents = JSON.stringify(profileEvents.map((event) => event.payload));
      expect(serializedProfileEvents).not.toContain('+249911000010');
      expect(serializedProfileEvents).not.toContain('rec@example.com');
      expect(serializedProfileEvents).not.toContain('اسم جديد');
    });

    it('a manager resets a staff password: old password and sessions stop working', async () => {
      const created = await as(tok.manager)
        .post('/staff', { fullName: 'Reset Me', phone: '+249911000020', password: PASSWORD, assignments: [{ role: 'RECEPTIONIST', branchId: ids.b1 }] })
        .expect(201);
      const login = (password: string, ip: string) => http().post('/auth/staff/login').set('X-Forwarded-For', ip).send({ login: '+249911000020', password });
      const first = await login(PASSWORD, '10.8.0.1').expect(200);
      const temp = 'temporary-password-42';
      await as(tok.manager).post(`/staff/${created.body.id}/password`, { password: 'short' }).expect(400);
      await as(tok.manager).post(`/staff/${created.body.id}/password`, { password: temp }).expect(200);
      await login(PASSWORD, '10.8.0.2').expect(401);
      await login(temp, '10.8.0.3').expect(200);
      await http().post('/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401); // earlier session ended
      await as(tok.manager).post(`/staff/${ids.owner}/password`, { password: temp }).expect(404); // outside a manager's reach
      await as(tok.owner).post(`/staff/${ids.owner}/password`, { password: temp }).expect(403); // own password: POST /auth/password
      const audit = await prisma.auditLog.findFirst({ where: { action: 'STAFF_PASSWORD_RESET', entityId: created.body.id } });
      expect(audit).not.toBeNull();
      expect(JSON.stringify(audit)).not.toContain(temp);
    });
  });

  describe('members and leads', () => {
    it('reception creates members in its own branch only, with unique phones', async () => {
      const m1 = await as(tok.rec1).post('/members', { fullName: 'أحمد علي', phone: '+249 912 000 001', homeBranchId: ids.b1 }).expect(201);
      ids.m1 = m1.body.id;
      ids.m1No = String(m1.body.memberNo);
      const memberCreatedEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'member.created', aggregateId: ids.m1 },
      });
      expect(memberCreatedEvent.payload).toMatchObject({
        memberId: ids.m1, branchId: ids.b1, memberNo: m1.body.memberNo,
      });
      expect(JSON.stringify(memberCreatedEvent.payload)).not.toContain('+249 912 000 001');
      expect(JSON.stringify(memberCreatedEvent.payload)).not.toContain('أحمد علي');
      const m2 = await as(tok.rec1).post('/members', { fullName: 'سارة محمد', phone: '+249912000002', homeBranchId: ids.b1, gender: 'FEMALE' }).expect(201);
      ids.m2 = m2.body.id;
      const m3 = await as(tok.rec2).post('/members', { fullName: 'Omar Hassan', phone: '+249912000003', homeBranchId: ids.b2 }).expect(201);
      ids.m3 = m3.body.id;
      await as(tok.rec1).post('/members', { fullName: 'dup', phone: '+249912000001', homeBranchId: ids.b1 }).expect(409);
      await as(tok.rec1).post('/members', { fullName: 'Test Name', phone: '+249912000009', homeBranchId: ids.b2 }).expect(403);
      await as(tok.rec1).post('/members', { fullName: 'Test Name', phone: '0912', homeBranchId: ids.b1 }).expect(400);
    });

    it('another branch cannot read or change the member (IDOR)', async () => {
      await as(tok.rec2).get(`/members/${ids.m1}`).expect(404);
      await as(tok.rec2).patch(`/members/${ids.m1}`, { notes: 'x' }).expect(404);
      const found = await as(tok.rec2).get('/members?q=أحمد').expect(200);
      expect(found.body.total).toBe(0);
      const mine = await as(tok.rec1).get('/members?q=أحمد').expect(200);
      expect(mine.body.items.map((m: { id: string }) => m.id)).toEqual([ids.m1]);
      await as(tok.trainer1).get(`/members/${ids.m1}`).expect(200);
      await as(tok.trainer1).patch(`/members/${ids.m1}`, { notes: 'x' }).expect(403);
    });

    it('owner can update and transfer a member atomically while preserving identity and audit history', async () => {
      const created = await as(tok.owner).post('/members', {
        fullName: 'عضو قابل للنقل',
        phone: '+249912000010',
        homeBranchId: ids.b1,
      }).expect(201);
      const memberId = created.body.id as string;
      const memberNo = created.body.memberNo as number;

      const updated = await as(tok.owner).patch(`/members/${memberId}`, {
        fullName: 'عضو تم تحديثه',
        phone: '+249912000011',
        gender: 'MALE',
        emergencyContactName: 'جهة طوارئ',
        emergencyContactPhone: '+249912000012',
        notes: 'تحديث موثق',
        status: 'ACTIVE',
      }).expect(200);
      expect(updated.body).toMatchObject({
        id: memberId,
        memberNo,
        fullName: 'عضو تم تحديثه',
        phone: '+249912000011',
        gender: 'MALE',
        emergencyContactName: 'جهة طوارئ',
        emergencyContactPhone: '+249912000012',
        notes: 'تحديث موثق',
        homeBranchId: ids.b1,
      });

      await as(tok.owner).patch(`/members/${memberId}`, { phone: '+249912000001' }).expect(409);
      const afterConflict = await as(tok.owner).get(`/members/${memberId}`).expect(200);
      expect(afterConflict.body.phone).toBe('+249912000011');

      await as(tok.rec2).get(`/members/${memberId}`).expect(404);
      const transferred = await as(tok.owner).post(`/members/${memberId}/transfer`, {
        homeBranchId: ids.b2,
      }).expect(201);
      expect(transferred.body).toMatchObject({
        id: memberId,
        memberNo,
        homeBranchId: ids.b2,
        fullName: 'عضو تم تحديثه',
        phone: '+249912000011',
      });
      await as(tok.rec1).get(`/members/${memberId}`).expect(404);
      const visibleToTargetBranch = await as(tok.rec2).get(`/members/${memberId}`).expect(200);
      expect(visibleToTargetBranch.body.homeBranchId).toBe(ids.b2);

      const audit = await prisma.auditLog.findMany({
        where: { entity: 'member', entityId: memberId },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((entry) => entry.action)).toEqual([
        'MEMBER_CREATED',
        'MEMBER_UPDATED',
        'MEMBER_TRANSFERRED',
      ]);
      expect(audit[1]?.actorUserId).toBe(ids.owner);
      expect(audit[2]?.data).toMatchObject({ from: ids.b1, to: ids.b2 });
      const updatedEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'member.updated', aggregateId: memberId },
      });
      expect(updatedEvent).toMatchObject({ aggregateVersion: 2, branchId: ids.b1 });
      expect(updatedEvent.payload).toMatchObject({ memberId, branchId: ids.b1 });
      expect((updatedEvent.payload as { changedFieldNames: string[] }).changedFieldNames).toContain('fullName');
      const transferredEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'member.transferred', aggregateId: memberId },
      });
      expect(transferredEvent).toMatchObject({ aggregateVersion: 3, branchId: ids.b2 });
      expect(transferredEvent.payload).toMatchObject({ memberId, fromBranchId: ids.b1, toBranchId: ids.b2 });
    });

    it('leads are followed up and converted once', async () => {
      const lead = await as(tok.rec1).post('/leads', { branchId: ids.b1, fullName: 'زائر', phone: '+249913000001', source: 'facebook' }).expect(201);
      const leadCreatedEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'crm.lead.created', aggregateId: lead.body.id },
      });
      expect(leadCreatedEvent.payload).toMatchObject({ leadId: lead.body.id, branchId: ids.b1, status: 'NEW' });
      await as(tok.rec1).patch(`/leads/${lead.body.id}`, { status: 'TRIAL', notes: 'internal follow-up note' }).expect(200);
      const leadUpdatedEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'crm.lead.updated', aggregateId: lead.body.id },
      });
      expect(leadUpdatedEvent.payload).toMatchObject({
        leadId: lead.body.id, branchId: ids.b1, previousStatus: 'NEW', status: 'TRIAL',
        changedFieldNames: expect.arrayContaining(['status', 'notes']),
      });
      await as(tok.rec1).post(`/leads/${lead.body.id}/follow-ups`, { note: 'اتصلت، سيأتي غداً' }).expect(201);
      const followUpEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'crm.lead.follow_up_recorded', aggregateId: lead.body.id },
      });
      expect(followUpEvent.payload).toMatchObject({
        leadId: lead.body.id, branchId: ids.b1, previousStatus: 'TRIAL', status: 'TRIAL',
      });
      const converted = await as(tok.rec1).post(`/leads/${lead.body.id}/convert`, {}).expect(201);
      expect(converted.body.phone).toBe('+249913000001');
      const conversionEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'crm.lead.converted', aggregateId: lead.body.id },
      });
      expect(conversionEvent.branchId).toBe(ids.b1);
      expect(conversionEvent.payload).toMatchObject({ leadId: lead.body.id, memberId: converted.body.id, branchId: ids.b1 });
      const leadEvents = await prisma.outboxEvent.findMany({ where: { aggregateType: 'lead', aggregateId: lead.body.id } });
      const leadPayloads = JSON.stringify(leadEvents.map((event) => event.payload));
      expect(leadPayloads).not.toContain('+249913000001');
      expect(leadPayloads).not.toContain('زائر');
      expect(leadPayloads).not.toContain('internal follow-up note');
      expect(leadPayloads).not.toContain('اتصلت، سيأتي غداً');
      await as(tok.rec1).post(`/leads/${lead.body.id}/convert`, {}).expect(409);
      const leads = await as(tok.rec2).get('/leads').expect(200);
      expect(leads.body.items).toHaveLength(0);
    });
  });

  describe('plans, sales and money', () => {
    it('only the owner defines plans, including multi-branch access', async () => {
      const packageType = await as(tok.owner).post('/plan-types', { name: 'شهري', sortOrder: 1 }).expect(201);
      expect(packageType.body).toMatchObject({ name: 'شهري', sortOrder: 1, isActive: true });
      await as(tok.manager).get('/plan-types').expect(403);
      const monthly = { name: 'شهري', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: packageType.body.id, showInApp: true };
      await as(tok.manager).post('/plans', monthly).expect(403);
      const monthlyPlan = await as(tok.owner).post('/plans', monthly).expect(201);
      ids.monthly = monthlyPlan.body.id;
      expect(monthlyPlan.body).toMatchObject({ typeId: packageType.body.id, typeName: 'شهري', showInApp: true });
      const createdPlanEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'membership.plan.created', aggregateId: ids.monthly },
      });
      expect(createdPlanEvent.payload).toMatchObject({
        planId: ids.monthly, plan: { id: ids.monthly, name: 'شهري', price: '15000.00', currency: 'SDG' },
      });
      ids.tenPack = (await as(tok.owner).post('/plans', { name: '10 جلسات', durationDays: 60, sessions: 10, price: '12000.00', access: 'ALL_BRANCHES' }).expect(201)).body.id;
      const sel = await as(tok.owner)
        .post('/plans', { name: 'فرعين', durationDays: 30, price: '20000.00', access: 'SELECTED_BRANCHES', allowedBranchIds: [ids.b1, ids.b2] })
        .expect(201);
      expect(sel.body.allowedBranchIds.sort()).toEqual([ids.b1, ids.b2].sort());
      await as(tok.owner).post('/plans', { name: 'bad', durationDays: 30, price: '1.00', access: 'SELECTED_BRANCHES' }).expect(400);
      const plans = await as(tok.rec1).get(`/plans?branchId=${ids.b1}`).expect(200);
      expect(plans.body).toHaveLength(3);
      const b2Only = await as(tok.owner).post('/plans', {
        branchId: ids.b2, name: 'خطة فرع بحري', durationDays: 30, price: '8000.00', access: 'HOME_BRANCH',
      }).expect(201);
      await as(tok.owner).patch(`/plans/${b2Only.body.id}`, { name: 'خطة فرع بحري معدّلة' }).expect(200);
      const updatedPlanEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'membership.plan.updated', aggregateId: b2Only.body.id },
      });
      expect(updatedPlanEvent.payload).toMatchObject({
        planId: b2Only.body.id, changedFieldNames: ['name'], plan: { name: 'خطة فرع بحري معدّلة' },
      });
      const managerPlans = await as(tok.manager).get('/plans').expect(200);
      expect(managerPlans.body.some((plan: { id: string }) => plan.id === b2Only.body.id)).toBe(false);
      const ownerPlans = await as(tok.owner).get('/plans').expect(200);
      expect(ownerPlans.body.some((plan: { id: string }) => plan.id === b2Only.body.id)).toBe(true);
      const packageStats = await as(tok.owner).get(`/plans/stats?branchId=${ids.b1}`).expect(200);
      expect(packageStats.body.items.find((item: { planId: string }) => item.planId === ids.monthly)).toMatchObject({ name: 'شهري', typeName: 'شهري', sold: 0 });
      const archived = await as(tok.owner).post(`/plans/${b2Only.body.id}/archive`).expect(201);
      expect(archived.body).toMatchObject({ isActive: false });
      expect(archived.body.archivedAt).toBeTruthy();
      const restored = await as(tok.owner).post(`/plans/${b2Only.body.id}/unarchive`).expect(201);
      expect(restored.body).toMatchObject({ isActive: true, archivedAt: null });
      const inactivePlan = await as(tok.owner).post('/plans', {
        branchId: ids.b2, name: 'خطة مؤرشفة غير نشطة', durationDays: 30, price: '7000.00', access: 'HOME_BRANCH',
      }).expect(201);
      await as(tok.owner).patch(`/plans/${inactivePlan.body.id}`, { isActive: false }).expect(200);
      const archivedInactive = await as(tok.owner).post(`/plans/${inactivePlan.body.id}/archive`).expect(201);
      expect(archivedInactive.body).toMatchObject({ isActive: false });
      const restoredInactive = await as(tok.owner).post(`/plans/${inactivePlan.body.id}/unarchive`).expect(201);
      expect(restoredInactive.body).toMatchObject({ isActive: false, archivedAt: null });
    });

    it('serializes plan edits with archive and never edits a plan after it is archived', async () => {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const plan = await as(tok.owner).post('/plans', {
          branchId: ids.b2,
          name: `Concurrent lifecycle ${attempt}`,
          durationDays: 30,
          price: '9000.00',
          access: 'HOME_BRANCH',
        }).expect(201);

        const [edit, archive] = await Promise.all([
          as(tok.owner).patch(`/plans/${plan.body.id}`, { isActive: false }),
          as(tok.owner).post(`/plans/${plan.body.id}/archive`),
        ]);
        expect(archive.status).toBe(201);
        expect([200, 409]).toContain(edit.status);

        const archived = await prisma.plan.findUniqueOrThrow({ where: { id: plan.body.id } });
        expect(archived.archivedAt).not.toBeNull();
        expect(archived.isActive).toBe(false);
        expect(archived.archivedWasActive).toBe(edit.status === 200 ? false : true);

        const restored = await as(tok.owner).post(`/plans/${plan.body.id}/unarchive`).expect(201);
        expect(restored.body.isActive).toBe(edit.status === 200 ? false : true);
      }
    });

    it('a sale needs an Idempotency-Key and a repeat does not sell twice', async () => {
      const body = { memberId: ids.m1, planId: ids.monthly, branchId: ids.b1 };
      await as(tok.rec1).post('/subscriptions', body).expect(400);
      const key = idem();
      const first = await as(tok.rec1).post('/subscriptions', body, key).expect(201);
      expect(first.body).toMatchObject({ state: 'ACTIVE', startDate: today, price: '15000.00', balance: '15000.00' });
      ids.sub1 = first.body.id;
      const memberProfile = await as(tok.rec1).get(`/members/${ids.m1}`).expect(200);
      expect(memberProfile.body.subscriptions.find((subscription: { id: string }) => subscription.id === ids.sub1)).toMatchObject({ currency: 'SDG' });
      await as(tok.rec2).get(`/subscriptions/${ids.sub1}`).expect(404); // subscription belongs to another branch's member
      const issued = await as(tok.rec1).get(`/invoices?memberId=${ids.m1}&page=1&pageSize=1`).expect(200);
      expect(issued.body).toMatchObject({ total: 1, page: 1, pageSize: 1 });
       expect(issued.body.items).toHaveLength(1);
      expect(issued.body.items[0]).toMatchObject({ source: 'SUBSCRIPTION_SALE', total: '15000.00', outstanding: '15000.00', currency: 'SDG' });
      ids.invoice1 = issued.body.items[0].id;
      const saleEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'membership.subscription.sold', aggregateId: ids.sub1 },
      });
      expect(saleEvent.payload).toMatchObject({ subscriptionId: ids.sub1, memberId: ids.m1, branchId: ids.b1, invoiceId: ids.invoice1, amount: '15000.00', currency: 'SDG' });
      const invoiceEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.invoice.issued', aggregateId: ids.invoice1 },
      });
      expect(invoiceEvent.payload).toMatchObject({ invoiceId: ids.invoice1, memberId: ids.m1, branchId: ids.b1, total: '15000.00', currency: 'SDG' });
      await as(tok.rec2).get(`/invoices/${ids.invoice1}`).expect(404);
      await expect(prisma.$executeRawUnsafe(`UPDATE invoices SET total = total WHERE id = '${ids.invoice1}'`)).rejects.toThrow(/immutable/);
      const again = await as(tok.rec1).post('/subscriptions', body, key).expect(201);
      expect(again.headers['idempotent-replay']).toBe('true');
      expect(again.body.id).toBe(ids.sub1);
      await as(tok.rec1).post('/subscriptions', { ...body, branchId: ids.b2 }, key).expect(422); // same key, other body
      expect(await prisma.subscription.count({ where: { memberId: ids.m1 } })).toBe(1);
    });

    it('renews sequentially, rejects overlaps, and serializes concurrent sales per member', async () => {
      const member = await as(tok.rec1).post('/members', {
        fullName: 'Renewal Test Member',
        phone: '+249912000101',
        homeBranchId: ids.b1,
      }).expect(201);

      const first = await as(tok.rec1).post('/subscriptions', {
        memberId: member.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
        startDate: today,
      }, idem()).expect(201);
      const renewal = await as(tok.rec1).post('/subscriptions', {
        memberId: member.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
      }, idem()).expect(201);
      expect(renewal.body.startDate).toBe(addDays(first.body.endDate, 1));
      await as(tok.rec1).post(`/subscriptions/${first.body.id}/freeze`, { reason: 'future renewal already sold' }).expect(409);

      await as(tok.rec1).post('/subscriptions', {
        memberId: member.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
        startDate: renewal.body.startDate,
      }, idem()).expect(409);
      expect(await prisma.subscription.count({ where: { memberId: member.body.id } })).toBe(2);
      expect(await prisma.invoice.count({ where: { memberId: member.body.id } })).toBe(2);

      const frozenMember = await as(tok.rec1).post('/members', {
        fullName: 'Frozen Renewal Member',
        phone: '+249912000102',
        homeBranchId: ids.b1,
      }).expect(201);
      const frozenSale = await as(tok.rec1).post('/subscriptions', {
        memberId: frozenMember.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
        startDate: today,
      }, idem()).expect(201);
      await as(tok.rec1).post(`/subscriptions/${frozenSale.body.id}/freeze`, { reason: 'renewal safety test' }).expect(200);
      await as(tok.rec1).post('/subscriptions', {
        memberId: frozenMember.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
        startDate: addDays(frozenSale.body.endDate, 1),
      }, idem()).expect(409);
      expect(await prisma.subscription.count({ where: { memberId: frozenMember.body.id } })).toBe(1);
      expect(await prisma.invoice.count({ where: { memberId: frozenMember.body.id } })).toBe(1);

      // Simulate a legacy scheduled renewal created before the overlap guard.
      const plan = await prisma.plan.findUniqueOrThrow({ where: { id: ids.monthly } });
      const futureStart = addDays(frozenSale.body.endDate, 1);
      const future = await prisma.subscription.create({
        data: {
          memberId: frozenMember.body.id,
          planId: ids.monthly,
          soldAtBranchId: ids.b1,
          startDate: toDbDate(futureStart),
          endDate: toDbDate(addDays(futureStart, plan.durationDays - 1)),
          listPrice: new Prisma.Decimal(frozenSale.body.listPrice),
          price: new Prisma.Decimal(frozenSale.body.price),
          currency: frozenSale.body.currency,
          access: frozenSale.body.access,
          allowedBranchIds: frozenSale.body.allowedBranchIds,
          remainingSessions: frozenSale.body.remainingSessions,
          maxFreezeDays: frozenSale.body.maxFreezeDays,
          createdById: ids.owner,
        },
      });
      await prisma.subscription.update({ where: { id: frozenSale.body.id }, data: { maxFreezeDays: 1 } });
      const openFreeze = await prisma.subscriptionFreeze.findFirstOrThrow({ where: { subscriptionId: frozenSale.body.id, endDate: null } });
      await prisma.subscriptionFreeze.update({ where: { id: openFreeze.id }, data: { startDate: toDbDate(addDays(today, -3)) } });
      await as(tok.rec1).post(`/subscriptions/${frozenSale.body.id}/unfreeze`).expect(409);
      expect((await prisma.subscription.findUniqueOrThrow({ where: { id: frozenSale.body.id } })).status).toBe('FROZEN');
      await as(tok.manager).post(`/subscriptions/${future.id}/cancel`, { reason: 'cleanup legacy overlap' }).expect(200);
      const unfrozen = await as(tok.rec1).post(`/subscriptions/${frozenSale.body.id}/unfreeze`).expect(200);
      const freezeEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'membership.subscription.frozen', aggregateId: frozenSale.body.id },
      });
      expect(freezeEvent.payload).toMatchObject({ subscriptionId: frozenSale.body.id, memberId: frozenMember.body.id, branchId: ids.b1 });
      const unfreezeEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'membership.subscription.unfrozen', aggregateId: frozenSale.body.id },
      });
      expect(unfreezeEvent.payload).toMatchObject({ subscriptionId: frozenSale.body.id, memberId: frozenMember.body.id, branchId: ids.b1 });
      expect(unfrozen.body.endDate).toBe(addDays(frozenSale.body.endDate, 1));
      const afterUnfreeze = await as(tok.rec1).post('/subscriptions', {
        memberId: frozenMember.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
      }, idem()).expect(201);
      expect(afterUnfreeze.body.startDate).toBe(addDays(unfrozen.body.endDate, 1));

      const concurrentMember = await as(tok.rec1).post('/members', {
        fullName: 'Concurrent Renewal Member',
        phone: '+249912000103',
        homeBranchId: ids.b1,
      }).expect(201);
      const concurrentBody = {
        memberId: concurrentMember.body.id,
        planId: ids.monthly,
        branchId: ids.b1,
        startDate: today,
      };
      const concurrent = await Promise.all([
        as(tok.rec1).post('/subscriptions', concurrentBody, idem()),
        as(tok.rec1).post('/subscriptions', concurrentBody, idem()),
      ]);
      expect(concurrent.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(await prisma.subscription.count({ where: { memberId: concurrentMember.body.id } })).toBe(1);

      // Keep later reporting/import fixtures isolated: reverse the test-only sales.
      for (const subscriptionId of [first.body.id, renewal.body.id, frozenSale.body.id, afterUnfreeze.body.id]) {
        await as(tok.manager).post(`/subscriptions/${subscriptionId}/cancel`, { reason: 'test cleanup' }).expect(200);
      }
      const successfulConcurrentSale = concurrent.find((response) => response.status === 201);
      await as(tok.manager).post(`/subscriptions/${successfulConcurrentSale?.body.id}/cancel`, { reason: 'test cleanup' }).expect(200);
    });

    it('discounts need discount.apply', async () => {
      const body = { memberId: ids.m2, planId: ids.tenPack, branchId: ids.b1, price: '10000.00' };
      await as(tok.rec1).post('/subscriptions', body, idem()).expect(403);
      const sold = await as(tok.manager).post('/subscriptions', body, idem()).expect(201);
      expect(sold.body).toMatchObject({ listPrice: '12000.00', price: '10000.00', remainingSessions: 10, access: 'ALL_BRANCHES' });
      ids.sub2 = sold.body.id;
      await as(tok.manager).post('/subscriptions', { ...body, price: '13000.00' }, idem()).expect(400);
    });

    it('debt blocks the door (F-37), with the reason recorded', async () => {
      const d = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.m1 }).expect(201);
      expect(d.body).toMatchObject({ result: 'DENIED', reason: 'OUTSTANDING_BALANCE', balance: '15000.00' });
    });

    it('cash needs an open drawer; payments get branch receipt numbers', async () => {
      const pay = { memberId: ids.m1, branchId: ids.b1, amount: '15000.00', method: 'CASH' };
      await as(tok.rec2).post('/payments', { memberId: ids.m1, branchId: ids.b2, amount: '100.00', method: 'CARD' }, idem()).expect(404);
      await as(tok.rec1).post('/payments', pay, idem()).expect(409);
      const session = await as(tok.rec1).post('/cash-sessions/open', { branchId: ids.b1, openingFloat: '1000.00' }).expect(201);
      ids.session1 = session.body.id;
      const otherBranchSessions = await as(tok.rec2).get('/cash-sessions').expect(200);
      expect(otherBranchSessions.body.items.some((row: { id: string }) => row.id === ids.session1)).toBe(false);
      await as(tok.rec2).post(`/cash-sessions/${ids.session1}/close`, { countedCash: '0.00' }).expect(404);
      await as(tok.rec1).post('/cash-sessions/open', { branchId: ids.b1, openingFloat: '0.00' }).expect(409);
      const key = idem();
      const paid = await as(tok.rec1).post('/payments', pay, key).expect(201);
      expect(paid.body).toMatchObject({ receiptNo: 'KRT1-000001', amount: '15000.00', memberBalance: '0.00', unallocatedAmount: '0.00' });
      expect(paid.body.allocations).toEqual([expect.objectContaining({ invoiceId: ids.invoice1, amount: '15000.00' })]);
      ids.pay1 = paid.body.id;
      const paymentEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.payment.collected', aggregateId: ids.pay1 },
      });
      expect(paymentEvent.payload).toMatchObject({ paymentId: ids.pay1, memberId: ids.m1, branchId: ids.b1, amount: '15000.00', currency: 'SDG', method: 'CASH' });
      const allocationEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.payment.allocation_created', aggregateId: ids.pay1 },
      });
      expect(allocationEvent.payload).toMatchObject({ paymentId: ids.pay1, invoiceId: ids.invoice1, amount: '15000.00', currency: 'SDG' });
      await as(tok.rec1).post('/payments', pay, key).expect(201);
      expect(await prisma.payment.count({ where: { memberId: ids.m1 } })).toBe(1);
      const card = await as(tok.manager).post('/payments', { memberId: ids.m2, branchId: ids.b1, amount: '10000.00', method: 'CARD' }, idem()).expect(201);
      expect(card.body.receiptNo).toBe('KRT1-000002');
      await as(tok.rec2).get(`/payments/${ids.pay1}`).expect(404);
      await as(tok.trainer1).post('/payments', pay, idem()).expect(403);
    });
  });

  describe('the door', () => {
    it('allows a paid member at the home branch, then treats a quick repeat as a duplicate', async () => {
      const ok = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberNo: Number(ids.m1No) }).expect(201);
      expect(ok.body).toMatchObject({ result: 'ALLOWED', reason: 'OK', member: { id: ids.m1 } });
      const accessEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'operations.access_decision.recorded', aggregateId: ok.body.decisionId },
      });
      expect(accessEvent.payload).toMatchObject({ decisionId: ok.body.decisionId, branchId: ids.b1, memberId: ids.m1, result: 'ALLOWED', reason: 'OK' });
      const dup = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.m1 }).expect(201);
      expect(dup.body.reason).toBe('DUPLICATE_RECENT');
      const firstPage = await as(tok.rec1).get(`/check-ins?branchId=${ids.b1}&page=1&pageSize=1`).expect(200);
      const secondPage = await as(tok.rec1).get(`/check-ins?branchId=${ids.b1}&page=2&pageSize=1`).expect(200);
      expect(firstPage.body.total).toBeGreaterThanOrEqual(2);
      expect(firstPage.body).toMatchObject({ page: 1, pageSize: 1 });
      expect(secondPage.body).toMatchObject({ total: firstPage.body.total, page: 2, pageSize: 1 });
      expect(firstPage.body.items[0].id).not.toBe(secondPage.body.items[0].id);
      await as(tok.rec1).get(`/check-ins?branchId=${ids.b1}&pageSize=101`).expect(400);
      const memberHistory = await as(tok.rec1).get(`/check-ins?branchId=${ids.b1}&memberId=${ids.m1}&pageSize=100`).expect(200);
      expect(memberHistory.body.items.length).toBeGreaterThanOrEqual(2);
      await as(tok.kiosk1).get(`/check-ins?branchId=${ids.b1}&memberId=${ids.m1}`).expect(403);
    });

    it('returns a branch-local read-only member calendar and excludes duplicate-allowed scans', async () => {
      const calendar = await as(tok.rec1).get(
        `/members/${ids.m1}/attendance-calendar?branchId=${ids.b1}&from=${addDays(today, -1)}&to=${today}`,
      ).expect(200);
      expect(calendar.body.summary.allowedEntries).toBe(1);
      expect(calendar.body.summary.deniedAttempts).toBeGreaterThanOrEqual(1);
      expect(calendar.body.days).toHaveLength(2);
      expect(calendar.body.days[0]).toMatchObject({
        date: addDays(today, -1), allowedEntries: 0, deniedAttempts: 0, status: 'NO_ACTIVITY',
      });
      expect(calendar.body.days[1]).toMatchObject({
        date: today, allowedEntries: 1, hasAttendance: true, status: 'ATTENDED',
      });
      await as(tok.rec2).get(
        `/members/${ids.m1}/attendance-calendar?branchId=${ids.b1}&from=${today}&to=${today}`,
      ).expect(403);
      await as(tok.kiosk1).get(
        `/members/${ids.m1}/attendance-calendar?branchId=${ids.b1}&from=${today}&to=${today}`,
      ).expect(403);
      await as(tok.rec1).get(
        `/members/${ids.m1}/attendance-calendar?branchId=${ids.b1}&from=2026-02-30&to=${today}`,
      ).expect(400);
      await as(tok.rec1).get(
        `/members/${ids.m1}/attendance-calendar?branchId=${ids.b1}&from=${addDays(today, -93)}&to=${today}`,
      ).expect(400);
    });

    it('keeps analytics, branch comparison and calendar export permissions separate', async () => {
      await as(tok.rec1).get(`/attendance/analytics/summary?branchId=${ids.b1}&from=${today}&to=${today}`).expect(403);
      await as(tok.rec1).get(`/attendance/analytics/branches?from=${today}&to=${today}`).expect(403);
      const summary = await as(tok.owner).get(
        `/attendance/analytics/summary?branchId=${ids.b1}&from=${addDays(today, -1)}&to=${today}`,
      ).expect(200);
      expect(summary.body.totals.successfulVisits).toBeGreaterThanOrEqual(1);
      expect(summary.body.totals.uniqueMembers).toBeGreaterThanOrEqual(1);
      expect(summary.body.genderBasis).toBe('CURRENT_MEMBER_PROFILE');
      expect(summary.body.genderDistribution.some((row: { gender: string; suppressed: boolean }) =>
        row.gender === 'UNSPECIFIED' && row.suppressed,
      )).toBe(true);
      const byGender = await as(tok.owner).get(
        `/attendance/analytics/by-gender?branchId=${ids.b1}&from=${today}&to=${today}`,
      ).expect(200);
      expect(byGender.body.genderDistribution).toBeDefined();
      const trends = await as(tok.owner).get(
        `/attendance/analytics/trends?branchId=${ids.b1}&from=${today}&to=${today}`,
      ).expect(200);
      expect(trends.body.trends).toHaveLength(1);
      const monthlyTrends = await as(tok.owner).get(
        `/attendance/analytics/trends?branchId=${ids.b1}&from=${today}&to=${today}&groupBy=MONTH`,
      ).expect(200);
      expect(monthlyTrends.body).toMatchObject({ groupBy: 'MONTH' });
      expect(monthlyTrends.body.trends).toHaveLength(1);
      const weeklyTrends = await as(tok.owner).get(
        `/attendance/analytics/trends?branchId=${ids.b1}&from=${today}&to=${today}&groupBy=WEEK`,
      ).expect(200);
      expect(weeklyTrends.body).toMatchObject({ groupBy: 'WEEK' });
      expect(weeklyTrends.body.trends).toHaveLength(1);
      expect(weeklyTrends.body.trends[0].periodEnd).toBe(today);
      const periodComparison = await as(tok.owner).get(
        `/attendance/analytics/period-comparison?branchId=${ids.b1}&from=${today}&to=${today}&compareFrom=${addDays(today, -1)}&compareTo=${addDays(today, -1)}`,
      ).expect(200);
      expect(periodComparison.body.changes.successfulVisits.current).toBeGreaterThanOrEqual(1);
      expect(periodComparison.body.changes.successfulVisits.difference).toBeDefined();
      const comparison = await as(tok.owner).get(
        `/attendance/analytics/branches?from=${today}&to=${today}`,
      ).expect(200);
      expect(comparison.body.branches.map((row: { branch: { id: string } }) => row.branch.id)).toContain(ids.b1);
      await as(tok.accountant).get(
        `/attendance/analytics/export?branchId=${ids.b1}&from=${today}&to=${today}&format=CSV`,
      ).expect(403);
      const exported = await as(tok.owner).get(
        `/attendance/analytics/export?branchId=${ids.b1}&from=${today}&to=${today}&format=CSV`,
      ).expect(200);
      expect(exported.body).toMatchObject({ format: 'CSV', report: { branch: { id: ids.b1 } } });
    });

    it('a home-branch plan denies cross-branch access without disclosing member details', async () => {
      const d = await as(tok.rec2).post('/check-ins', { branchId: ids.b2, memberId: ids.m1 }).expect(201);
      ids.crossBranchDecision = d.body.decisionId;
      expect(d.body).toMatchObject({
        result: 'DENIED',
        reason: 'BRANCH_NOT_ALLOWED',
        member: null,
        balance: null,
        balanceCurrency: null,
        subscription: null,
      });
      const history = await as(tok.rec2).get(`/check-ins?branchId=${ids.b2}&page=1&pageSize=100`).expect(200);
      const listed = history.body.items.find((row: { id: string }) => row.id === d.body.decisionId);
      expect(listed).toBeDefined();
      expect(listed.member).toBeNull();
      const calendar = await as(tok.rec2).get(
        `/members/${ids.m1}/attendance-calendar?branchId=${ids.b2}&from=${today}&to=${today}`,
      ).expect(200);
      expect(calendar.body.summary.deniedAttempts).toBe(0);
      expect(calendar.body.days[0].status).toBe('NO_ACTIVITY');
    });

    it('requires organization-level permissions for all-branch history and returns branch identity', async () => {
      await as(tok.rec1).get('/check-ins').expect(403);
      await as(tok.manager).get('/check-ins').expect(403);
      await as(tok.kiosk1).get('/check-ins').expect(403);

      const all = await as(tok.owner).get(`/check-ins?date=${today}&page=1&pageSize=100`).expect(200);
      const crossBranchDenial = all.body.items.find((row: { id: string }) => row.id === ids.crossBranchDecision);
      expect(all.body.items.every((row: { branch: { id: string; timezone: string } }) => Boolean(row.branch?.id && row.branch?.timezone))).toBe(true);
      expect(all.body.items.some((row: { branch: { id: string } }) => row.branch.id === ids.b1)).toBe(true);
      expect(all.body.items.some((row: { branch: { id: string } }) => row.branch.id === ids.b2)).toBe(true);
      expect(crossBranchDenial).toMatchObject({
        result: 'DENIED',
        member: null,
        branch: { id: ids.b2, code: 'OMD1', timezone: 'Africa/Khartoum' },
      });
    });

    it('an all-branches session pack works anywhere and counts down', async () => {
      const d = await as(tok.rec2).post('/check-ins', { branchId: ids.b2, memberId: ids.m2 }).expect(201);
      expect(d.body).toMatchObject({ result: 'ALLOWED', reason: 'OK', subscription: { remainingSessions: 9 } });
    });

    it('denies members with no valid subscription and inactive members with precise reasons', async () => {
      const created = await as(tok.rec1).post('/members', {
        fullName: 'No Subscription Member', phone: '+249912000099', homeBranchId: ids.b1,
      }).expect(201);
      ids.noSubMember = created.body.id;
      const noSubscription = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.noSubMember }).expect(201);
      expect(noSubscription.body).toMatchObject({ result: 'DENIED', reason: 'NO_VALID_SUBSCRIPTION' });
      await as(tok.rec1).patch(`/members/${ids.noSubMember}`, { status: 'INACTIVE' }).expect(200);
      const inactive = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.noSubMember }).expect(201);
      expect(inactive.body).toMatchObject({ result: 'DENIED', reason: 'MEMBER_INACTIVE' });
      const history = await as(tok.rec1).get(`/check-ins?branchId=${ids.b1}&page=1&pageSize=100`).expect(200);
      expect(history.body.items.some((row: { id: string; reason: string }) => row.id === noSubscription.body.decisionId && row.reason === 'NO_VALID_SUBSCRIPTION')).toBe(true);
      expect(history.body.items.some((row: { id: string; reason: string }) => row.id === inactive.body.decisionId && row.reason === 'MEMBER_INACTIVE')).toBe(true);
    });

    it('denies a session-pack entry after its remaining sessions are exhausted', async () => {
      await prisma.subscription.update({ where: { id: ids.sub2 }, data: { remainingSessions: 0 } });
      // Use the home branch, where this member has no prior ALLOWED scan in the duplicate window.
      const denied = await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.m2 }).expect(201);
      expect(denied.body).toMatchObject({ result: 'DENIED', reason: 'NO_SESSIONS_LEFT' });
      // Restore the fixture so the later QR success/replay test can exercise an allowed entry.
      await prisma.subscription.update({ where: { id: ids.sub2 }, data: { remainingSessions: 9 } });
    });

    it('needs exactly one way to identify the member, and a branch in scope', async () => {
      await as(tok.rec1).post('/check-ins', { branchId: ids.b1 }).expect(400);
      await as(tok.rec1).post('/check-ins', { branchId: ids.b1, memberId: ids.m1, memberNo: 1 }).expect(400);
      await as(tok.rec1).post('/check-ins', { branchId: ids.b2, memberId: ids.m1 }).expect(403);
    });

    it('frozen subscriptions are refused and the end date moves on unfreeze', async () => {
      const sold = await as(tok.rec2).post('/subscriptions', { memberId: ids.m3, planId: ids.monthly, branchId: ids.b2, price: '15000.00' }, idem()).expect(201);
      await as(tok.rec2).post('/cash-sessions/open', { branchId: ids.b2, openingFloat: '0.00' }).expect(201);
      await as(tok.rec2).post('/payments', { memberId: ids.m3, branchId: ids.b2, amount: '15000.00', method: 'CASH' }, idem()).expect(201);
      const frozen = await as(tok.rec2).post(`/subscriptions/${sold.body.id}/freeze`, { reason: 'سفر' }).expect(200);
      expect(frozen.body.state).toBe('FROZEN');
      const d = await as(tok.rec2).post('/check-ins', { branchId: ids.b2, memberId: ids.m3 }).expect(201);
      expect(d.body.reason).toBe('SUBSCRIPTION_FROZEN');
      await prisma.subscription.update({ where: { id: sold.body.id }, data: { maxFreezeDays: 1 } });
      const openFreeze = await prisma.subscriptionFreeze.findFirstOrThrow({ where: { subscriptionId: sold.body.id, endDate: null } });
      await prisma.subscriptionFreeze.update({ where: { id: openFreeze.id }, data: { startDate: toDbDate(addDays(today, -3)) } });
      const back = await as(tok.rec2).post(`/subscriptions/${sold.body.id}/unfreeze`).expect(200);
      expect(back.body).toMatchObject({ state: 'ACTIVE', endDate: addDays(sold.body.endDate, 1), frozenDaysUsed: 1 });
    });
  });

  describe('member app and QR', () => {
    let memberToken = '';
    let memberRefresh = '';

    it('logs a member in with a one-time code', async () => {
      await http().post('/member/auth/otp/request').send({ phone: '+249912000002' }).expect(202);
      await http().post('/member/auth/otp/request').send({ phone: '+249999999999' }).expect(202); // not a member: same answer
      const sender = app.get<MemoryOtpSender>(OTP_SENDER);
      const code = sender.sent.get('+249912000002');
      expect(code).toMatch(/^\d{6}$/);
      expect(sender.sent.has('+249999999999')).toBe(false);
      await http().post('/member/auth/otp/verify').send({ phone: '+249912000002', code: code === '000000' ? '111111' : '000000' }).expect(401);
      const ok = await http().post('/member/auth/otp/verify').send({ phone: '+249912000002', code }).expect(200);
      memberToken = ok.body.accessToken;
      memberRefresh = ok.body.refreshToken;
      await http().post('/member/auth/otp/verify').send({ phone: '+249912000002', code }).expect(401); // single use
    });

    it('lists only published packages in the member app catalogue', async () => {
      const catalogue = await http().get('/member/packages').set('Authorization', `Bearer ${memberToken}`).expect(200);
      expect(catalogue.body).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: ids.monthly, name: 'شهري', typeName: 'شهري' }),
      ]));
    });

    it('keeps member and staff tokens apart', async () => {
      const me = await http().get('/member/me').set('Authorization', `Bearer ${memberToken}`).expect(200);
      expect(me.body).toMatchObject({ fullName: 'سارة محمد', balance: '0.00' });
      await http().get('/members').set('Authorization', `Bearer ${memberToken}`).expect(401);
      await http().get('/member/me').set('Authorization', `Bearer ${tok.rec1}`).expect(401);
      await http().post('/auth/refresh').send({ refreshToken: memberRefresh }).expect(401); // staff refresh rejects a member token
      const rotated = await http().post('/member/auth/refresh').send({ refreshToken: memberRefresh }).expect(200);
      memberToken = rotated.body.accessToken;
    });

    // MEM-APP-PHOTO: the member changes their own photo only when the club allows it.
    it('lets a member change their photo from the app once the owner turns it on', async () => {
      const bearer = { Authorization: `Bearer ${memberToken}` };
      const image = 'data:image/png;base64,iVBORw0KGgo=';
      const before = await http().get('/member/me').set(bearer).expect(200);
      expect(before.body).toMatchObject({ hasPhoto: false, canChangePhoto: false });
      await http().get('/member/me/photo').set(bearer).expect(404);
      await http().put('/member/me/photo').set(bearer).send({ image }).expect(403);
      await as(tok.owner).put('/subscription-settings', { memberPhotoSelfService: true }).expect(200)
        .then((r) => expect(r.body.memberPhotoSelfService).toBe(true));
      await http().put('/member/me/photo').set(bearer).send({ image: 'not a picture' }).expect(400);
      const saved = await http().put('/member/me/photo').set(bearer).send({ image }).expect(200);
      expect(saved.body.image).toBe(image);
      expect((await http().get('/member/me').set(bearer).expect(200)).body).toMatchObject({ hasPhoto: true, canChangePhoto: true });
      // Staff see the same photo on the member's profile; the audit says the member changed it from the app.
      expect((await as(tok.rec1).get(`/members/${ids.m2}/photo`).expect(200)).body.image).toBe(image);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_PHOTO_UPDATED', entityId: ids.m2 }, orderBy: { createdAt: 'desc' } });
      expect(audit.data).toMatchObject({ source: 'member_app' });
      expect(audit.actorRoles).toEqual(['MEMBER']);
      await as(tok.owner).put('/subscription-settings', { memberPhotoSelfService: false }).expect(200);
      await http().put('/member/me/photo').set(bearer).send({ image }).expect(403);
      // Staff tokens cannot use the member route.
      await http().put('/member/me/photo').set('Authorization', `Bearer ${tok.rec1}`).send({ image }).expect(401);
    });

    it('records expired QR attempts with QR_EXPIRED before accepting fresh QR scans', async () => {
      const env = app.get<AppEnv>(APP_ENV);
      const expired = issueQr(
        deriveQrKey(env.jwtAccessSecret),
        ids.m2,
        Date.now() - (QR_TTL_SECONDS + 1) * 1000,
      );
      const denied = await as(tok.kiosk1).post('/check-ins', { branchId: ids.b1, qrToken: expired.token }).expect(201);
      expect(denied.body).toMatchObject({ result: 'DENIED', reason: 'QR_EXPIRED' });
      const history = await as(tok.rec1).get(`/check-ins?branchId=${ids.b1}&page=1&pageSize=100`).expect(200);
      expect(history.body.items.some((row: { id: string; reason: string }) => row.id === denied.body.decisionId && row.reason === 'QR_EXPIRED')).toBe(true);
    });

    it('a kiosk admits a fresh QR once; a replay is refused', async () => {
      const qr = await http().get('/member/me/qr').set('Authorization', `Bearer ${memberToken}`).expect(200);
      const first = await as(tok.kiosk1).post('/check-ins', { branchId: ids.b1, qrToken: qr.body.token }).expect(201);
      expect(first.body).toMatchObject({ result: 'ALLOWED', reason: 'OK', member: { id: ids.m2 } });
      const replay = await as(tok.kiosk1).post('/check-ins', { branchId: ids.b1, qrToken: qr.body.token }).expect(201);
      expect(replay.body).toMatchObject({ result: 'DENIED', reason: 'QR_REUSED' });
      const forged = await as(tok.kiosk1).post('/check-ins', { branchId: ids.b1, qrToken: `${qr.body.token}x` }).expect(201);
      expect(forged.body.reason).toBe('INVALID_QR');
      await as(tok.kiosk1).get(`/members/${ids.m2}`).expect(403); // kiosk can only check in
      const visits = await http().get('/member/me/visits').set('Authorization', `Bearer ${memberToken}`).expect(200);
      expect(visits.body).toHaveLength(2);
    });
  });

  describe('refunds, cancellation, cash close and the ledger', () => {
    it('refunds need payment.refund and never exceed what was paid', async () => {
      await as(tok.rec1).post(`/payments/${ids.pay1}/refund`, { amount: '1000.00', reason: 'x' }, idem()).expect(403);
      await as(tok.accountant).post(`/payments/${ids.pay1}/refund`, { amount: '1000.00', reason: 'allocated payment' }, idem()).expect(409);
      // An accountant assigned only to branch 2 must not refund a payment from branch 1 by guessing its UUID.
      const paymentBeforeDeniedRefund = await prisma.payment.findUniqueOrThrow({ where: { id: ids.pay1 } });
      const beforeDeniedRefund = {
        payments: await prisma.payment.count(),
        allocations: await prisma.paymentAllocation.count(),
        journalEntries: await prisma.journalEntry.count(),
        journalLines: await prisma.journalLine.count(),
        auditLogs: await prisma.auditLog.count(),
        outboxEvents: await prisma.outboxEvent.count(),
      };
      await as(tok.accountant2).post(`/payments/${ids.pay1}/refund`, { amount: '1000.00', reason: 'cross-branch attempt' }, idem()).expect(404);
      expect(await prisma.payment.count()).toBe(beforeDeniedRefund.payments);
      expect(await prisma.paymentAllocation.count()).toBe(beforeDeniedRefund.allocations);
      expect(await prisma.journalEntry.count()).toBe(beforeDeniedRefund.journalEntries);
      expect(await prisma.journalLine.count()).toBe(beforeDeniedRefund.journalLines);
      expect(await prisma.auditLog.count()).toBe(beforeDeniedRefund.auditLogs);
      expect(await prisma.outboxEvent.count()).toBe(beforeDeniedRefund.outboxEvents);
      expect(await prisma.payment.findUniqueOrThrow({ where: { id: ids.pay1 } })).toEqual(paymentBeforeDeniedRefund);
      const payment = await as(tok.accountant).get(`/payments/${ids.pay1}`).expect(200);
      expect(payment.body.allocations).toHaveLength(1);
      await as(tok.accountant).post(`/payments/${ids.pay1}/refund`, { amount: '10000.01', reason: 'too much' }, idem()).expect(409);
    });

    it('cancelling a sale reverses its charge', async () => {
      const c = await as(tok.manager).post(`/subscriptions/${ids.sub1}/cancel`, { reason: 'طلب العضو' }).expect(200);
      expect(c.body).toMatchObject({ state: 'CANCELLED', balance: '-15000.00' });
      const invoice = await as(tok.manager).get(`/invoices/${ids.invoice1}`).expect(200);
      expect(invoice.body.creditNotes).toHaveLength(1);
      expect(invoice.body.creditNotes[0]).toMatchObject({ total: '15000.00' });
      const creditNoteEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.credit_note.issued', aggregateId: invoice.body.creditNotes[0].id },
      });
      expect(creditNoteEvent.payload).toMatchObject({ creditNoteId: invoice.body.creditNotes[0].id, invoiceId: ids.invoice1, total: '15000.00', currency: 'SDG' });
      const releasedAllocation = await prisma.paymentAllocation.findFirstOrThrow({
        where: { paymentId: ids.pay1, invoiceId: ids.invoice1, reversedAt: { not: null } },
      });
      const releaseEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.payment.allocation_released', aggregateId: ids.pay1 },
      });
      expect(releaseEvent.payload).toMatchObject({
        allocationId: releasedAllocation.id, paymentId: ids.pay1, invoiceId: ids.invoice1,
        creditNoteId: invoice.body.creditNotes[0].id, releasedAmount: '15000.00', currency: 'SDG',
      });
      const releaseAudit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'PAYMENT_ALLOCATION_RELEASED', entityId: releasedAllocation.id },
      });
      expect(releaseAudit).toMatchObject({ branchId: ids.b1, entity: 'payment_allocation' });
      await expect(prisma.$executeRawUnsafe(`UPDATE credit_notes SET reason = reason WHERE id = '${invoice.body.creditNotes[0].id}'`)).rejects.toThrow(/immutable/);
      expect(invoice.body.allocations).toHaveLength(0);
      const payment = await as(tok.accountant).get(`/payments/${ids.pay1}`).expect(200);
      expect(payment.body.allocations).toHaveLength(0);
      const refund = await as(tok.accountant).post(`/payments/${ids.pay1}/refund`, { amount: '5000.00', reason: 'تعويض بعد الإلغاء' }, idem()).expect(201);
      const refundEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.payment.refunded', aggregateId: ids.pay1 },
      });
      expect(refundEvent.payload).toMatchObject({ refundPaymentId: refund.body.id, originalPaymentId: ids.pay1, memberId: ids.m1, branchId: ids.b1, amount: '5000.00', currency: 'SDG' });
      const cancellationEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'membership.subscription.cancelled', aggregateId: ids.sub1 },
      });
      expect(cancellationEvent.payload).toMatchObject({ subscriptionId: ids.sub1, memberId: ids.m1, branchId: ids.b1 });
      expect(refund.body).toMatchObject({ kind: 'REFUND', amount: '5000.00', receiptNo: 'KRT1-000003', memberBalance: '-10000.00' });
      await as(tok.manager).post(`/subscriptions/${ids.sub1}/cancel`, { reason: 'again' }).expect(409);
      const statement = await as(tok.rec1).get(`/members/${ids.m1}/statement`).expect(200);
      expect(statement.body.map((l: { sourceType: string }) => l.sourceType)).toEqual(['SUBSCRIPTION_SALE', 'PAYMENT', 'CREDIT_NOTE', 'REFUND']);
    });

    it('closing the drawer posts the shortage', async () => {
      // float 1000 + cash 15000 - refund 5000 = 11000 expected; 10900 counted.
      const closed = await as(tok.rec1).post(`/cash-sessions/${ids.session1}/close`, { countedCash: '10900.00' }).expect(200);
      expect(closed.body).toMatchObject({ isOpen: false, expectedCash: '11000.00', countedCash: '10900.00', difference: '-100.00' });
      const closeEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.cash_session.closed', aggregateId: ids.session1 },
      });
      expect(closeEvent.payload).toMatchObject({ cashSessionId: ids.session1, branchId: ids.b1, countedCash: '10900.00', expectedCash: '11000.00', difference: '-100.00', currency: 'SDG' });
      await as(tok.rec1).post(`/cash-sessions/${ids.session1}/close`, { countedCash: '1.00' }).expect(409);
    });

    it('the database refuses edits and deletes of posted payments and closed drawers', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE payments SET amount = amount + 1 WHERE id = '${ids.pay1}'`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`UPDATE payments SET note = 'edited' WHERE id = '${ids.pay1}'`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`DELETE FROM payments WHERE id = '${ids.pay1}'`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`UPDATE cash_sessions SET counted_cash = 11000 WHERE id = '${ids.session1}'`)).rejects.toThrow(/closed session cannot change/);
      await expect(prisma.$executeRawUnsafe(`UPDATE cash_sessions SET closed_at = NULL, open_marker = 'OPEN' WHERE id = '${ids.session1}'`)).rejects.toThrow(/closed session cannot change/);
      await expect(prisma.$executeRawUnsafe(`DELETE FROM cash_sessions WHERE id = '${ids.session1}'`)).rejects.toThrow(/never deleted/);
    });

    it('an open drawer can only change by a complete, consistent close', async () => {
      const open = await prisma.cashSession.findFirstOrThrow({ where: { closedAt: null } });
      await expect(prisma.$executeRawUnsafe(`UPDATE cash_sessions SET opening_float = opening_float + 1 WHERE id = '${open.id}'`)).rejects.toThrow(/opening data cannot change/);
      await expect(prisma.$executeRawUnsafe(`UPDATE cash_sessions SET closing_note = 'x' WHERE id = '${open.id}'`)).rejects.toThrow(/complete close/);
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE cash_sessions SET open_marker = NULL, expected_cash = 10, counted_cash = 10, difference = 5, closed_by_id = opened_by_id, closed_at = now() WHERE id = '${open.id}'`,
        ),
      ).rejects.toThrow(/difference must equal/);
      const unchanged = await prisma.cashSession.findUniqueOrThrow({ where: { id: open.id } });
      expect(unchanged.closedAt).toBeNull();
      expect(unchanged.openMarker).toBe('OPEN');
    });

    it('the database refuses edits, deletes and unbalanced entries in the journal', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE journal_lines SET debit = debit + 1 WHERE debit > 0`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`DELETE FROM journal_entries`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`DELETE FROM audit_logs`)).rejects.toThrow(/append-only/);
      await expect(
        prisma.$transaction(async (tx) => {
          const e = await tx.journalEntry.create({ data: { branchId: ids.b1, currency: 'SDG', sourceType: 'TEST' } });
          await tx.journalLine.create({ data: { entryId: e.id, accountCode: '1000', debit: new Prisma.Decimal(5) } });
          await tx.journalLine.create({ data: { entryId: e.id, accountCode: '4000', credit: new Prisma.Decimal(4) } });
        }),
      ).rejects.toThrow(/not balanced/);
    });

    it('the trial balance balances independently per branch and currency', async () => {
      await prisma.journalEntry.create({
        data: {
          branchId: ids.b1,
          currency: 'USD',
          sourceType: 'TRIAL_BALANCE_CURRENCY_TEST',
          lines: {
            create: [
              { accountCode: '1000', debit: new Prisma.Decimal('125.00') },
              { accountCode: '3000', credit: new Prisma.Decimal('125.00') },
            ],
          },
        },
      });
      const tb = await as(tok.accountant).get('/reports/trial-balance').expect(200);
      expect(tb.body.length).toBeGreaterThan(0);
      expect(tb.body.every((row: { balanced: boolean }) => row.balanced)).toBe(true);
      const usd = tb.body.find((row: { branch: string; currency: string }) => row.branch === 'KRT1' && row.currency === 'USD');
      const sdg = tb.body.find((row: { branch: string; currency: string }) => row.branch === 'KRT1' && row.currency === 'SDG');
      expect(usd).toMatchObject({ totalDebit: '125.00', totalCredit: '125.00', balanced: true });
      expect(usd.lines).toContainEqual({ account: '1000', debit: '125.00', credit: '0.00' });
      expect(usd.lines).toContainEqual({ account: '3000', debit: '0.00', credit: '125.00' });
      expect(sdg).toBeDefined();
      expect(sdg.totalDebit).not.toBe('125.00');
      await as(tok.rec1).get('/reports/trial-balance').expect(403);
    });
  });

  describe('reports, import and audit', () => {
    it('branch figures add up to the total', async () => {
      await prisma.journalEntry.create({
        data: {
          branchId: ids.b1,
          currency: 'USD',
          sourceType: 'REPORT_CURRENCY_TEST',
          lines: {
            create: [
              { accountCode: '1000', debit: new Prisma.Decimal('125.00') },
              { accountCode: '4000', credit: new Prisma.Decimal('125.00') },
            ],
          },
        },
      });
      const r = await as(tok.owner).get(`/reports/summary?from=${today}&to=${today}`).expect(200);
      const sum = (k: string) => r.body.branches.reduce((s: number, b: Record<string, string>) => s + Number(b[k]), 0);
      expect(Number(r.body.total.revenue)).toBe(sum('revenue'));
      expect(Number(r.body.total.collectionsNet)).toBe(sum('collectionsNet'));
      const krt = r.body.branches.find((b: { branch: { code: string } }) => b.branch.code === 'KRT1');
      // sales 15000 + 10000 - cancelled 15000 = 10000; collections 15000 cash + 10000 card - 5000 refund = 20000
      expect(krt).toMatchObject({
        revenue: '10000.00', revenueCurrency: 'SDG', revenueByCurrency: { SDG: '10000.00', USD: '125.00' },
        collectionsCurrency: 'SDG', collectionsNet: '20000.00',
        collectionsByMethod: { CASH: '10000.00', CARD: '10000.00' },
        collectionsByCurrency: { SDG: { net: '20000.00', byMethod: { CASH: '10000.00', CARD: '10000.00' } } },
      });
      expect(r.body.total.revenueByCurrency.USD).toBe('125.00');
      expect(r.body.total.revenueByCurrency.SDG).toBe(r.body.total.revenue);
      const mgr = await as(tok.manager).get(`/reports/summary?from=${today}&to=${today}`).expect(200);
      expect(mgr.body.branches).toHaveLength(1);
      await as(tok.manager).get(`/reports/summary?from=${today}&to=${today}&branchId=${ids.b2}`).expect(403);
    });

    it('monthly statistics read revenue and expenses from posted ledger lines per currency', async () => {
      await prisma.journalEntry.create({
        data: {
          branchId: ids.b1,
          currency: 'USD',
          sourceType: 'MONTHLY_REPORT_TEST',
          postedAt: new Date('2025-02-15T12:00:00.000Z'),
          lines: {
            create: [
              { accountCode: '1000', debit: new Prisma.Decimal('70.00') },
              { accountCode: '4000', credit: new Prisma.Decimal('70.00') },
            ],
          },
        },
      });
      await prisma.journalEntry.create({
        data: {
          branchId: ids.b1,
          currency: 'USD',
          sourceType: 'MONTHLY_REPORT_TEST',
          postedAt: new Date('2025-02-15T12:00:00.000Z'),
          lines: {
            create: [
              { accountCode: '5100', debit: new Prisma.Decimal('20.00') },
              { accountCode: '1000', credit: new Prisma.Decimal('20.00') },
            ],
          },
        },
      });
      const subscription = await prisma.subscription.findFirstOrThrow({ where: { memberId: ids.m1 } });
      await prisma.subscription.update({ where: { id: subscription.id }, data: { sellerId: ids.owner } });
      const subscriptionSaleEntry = await prisma.journalEntry.create({
        data: {
          branchId: ids.b1,
          currency: 'USD',
          sourceType: 'MONTHLY_SUBSCRIPTION_INVOICE_TEST',
          postedAt: new Date('2025-02-15T12:00:00.000Z'),
          lines: {
            create: [
              { accountCode: '1000', debit: new Prisma.Decimal('35.00') },
              { accountCode: '4000', credit: new Prisma.Decimal('35.00') },
            ],
          },
        },
      });
      await prisma.invoice.create({
        data: {
          invoiceNo: 'MONTHLY-SUBSCRIPTION-2025-02',
          branchId: ids.b1,
          memberId: ids.m1,
          source: 'SUBSCRIPTION_SALE',
          status: 'ISSUED',
          issueDate: new Date('2025-02-15T00:00:00.000Z'),
          dueDate: new Date('2025-02-15T00:00:00.000Z'),
          currency: 'USD',
          subtotal: new Prisma.Decimal('35.00'),
          total: new Prisma.Decimal('35.00'),
          journalEntryId: subscriptionSaleEntry.id,
          lines: {
            create: [{
              lineNo: 1,
              kind: 'SUBSCRIPTION',
              description: 'Subscription monthly report test sale',
              subscriptionId: subscription.id,
              quantity: new Prisma.Decimal('1.000'),
              unitPrice: new Prisma.Decimal('35.00'),
              netAmount: new Prisma.Decimal('35.00'),
              lineTotal: new Prisma.Decimal('35.00'),
              revenueAccount: '4000',
            }],
          },
        },
      });
      // Use an isolated historical month so earlier tests' posted entries cannot affect the expected totals.
      const month = '2025-02';
      const report = await as(tok.owner).get(`/reports/monthly?month=${month}`).expect(200);
      const branch = report.body.branches.find((row: { branch: { id: string } }) => row.branch.id === ids.b1);
      expect(branch.byCurrency.USD).toMatchObject({
        revenue: '105.00', expenses: '20.00', net: '85.00', sales: '35.00', salesCount: 1,
      });
      expect(report.body.totalByCurrency.USD).toBeDefined();
      const ownerOwnSales = await as(tok.owner).get(`/reports/monthly?month=${month}&salesView=own`).expect(200);
      const ownerOwnBranch = ownerOwnSales.body.branches.find((row: { branch: { id: string } }) => row.branch.id === ids.b1);
      expect(ownerOwnBranch.byCurrency.USD).toMatchObject({ sales: '35.00', salesCount: 1 });
      expect(ownerOwnBranch.salesView).toBe('own');

      // General report access never implies subscription-sales access.
      const hidden = await as(tok.manager).get(`/reports/monthly?month=${month}`).expect(200);
      const hiddenBranch = hidden.body.branches.find((row: { branch: { id: string } }) => row.branch.id === ids.b1);
      expect(hiddenBranch.byCurrency.USD).not.toHaveProperty('sales');
      expect(hiddenBranch).not.toHaveProperty('salesBySeller');

      await prisma.rolePermissionSetting.create({
        data: {
          role: 'BRANCH_MANAGER', branchId: ids.b1, permission: 'report.sales.own',
          granted: true, updatedById: ids.owner,
        },
      });
      const ownOnly = await as(tok.manager).get(`/reports/monthly?month=${month}&salesView=all`).expect(200);
      const ownBranch = ownOnly.body.branches.find((row: { branch: { id: string } }) => row.branch.id === ids.b1);
      expect(ownBranch.salesView).toBe('own');
      expect(ownBranch.byCurrency.USD).toMatchObject({ sales: '0.00', salesCount: 0 });
      expect(ownBranch.salesBySeller).toEqual([]);

      await prisma.rolePermissionSetting.create({
        data: {
          role: 'BRANCH_MANAGER', branchId: ids.b1, permission: 'report.sales.all',
          granted: true, updatedById: ids.owner,
        },
      });
      const allSales = await as(tok.manager).get(`/reports/monthly?month=${month}&salesView=all`).expect(200);
      const allBranch = allSales.body.branches.find((row: { branch: { id: string } }) => row.branch.id === ids.b1);
      expect(allBranch.salesView).toBe('all');
      expect(allBranch.byCurrency.USD).toMatchObject({ sales: '35.00', salesCount: 1 });
      expect(allBranch.salesBySeller).toEqual([
        expect.objectContaining({ sellerId: ids.owner, sellerName: expect.any(String), currency: 'USD', sales: '35.00', salesCount: 1 }),
      ]);
      const switchedToOwn = await as(tok.manager).get(`/reports/monthly?month=${month}&salesView=own`).expect(200);
      const ownAfterGrant = switchedToOwn.body.branches.find((row: { branch: { id: string } }) => row.branch.id === ids.b1);
      expect(ownAfterGrant.byCurrency.USD).toMatchObject({ sales: '0.00', salesCount: 0 });
      expect(allSales.body.salesViewOptions).toEqual(['all', 'own']);

      await as(tok.manager).get(`/reports/monthly?month=${month}&branchId=${ids.b2}`).expect(403);
      await as(tok.owner).get('/reports/monthly?month=2026-13').expect(400);
    });

    it('import checks every row first and writes nothing on errors', async () => {
      const bad = 'full_name,phone,plan_name,start_date,end_date,opening_balance\nعلي,+249914000001,شهري,2026-12-01,2026-12-30,\nX,12345,,,,\n';
      const res = await as(tok.manager).post('/imports/members', { branchId: ids.b1, dryRun: false, csv: bad }).expect(200);
      expect(res.body.ok).toBe(false);
      expect(res.body.errors.map((e: { row: number; field: string }) => `${e.row}:${e.field}`)).toEqual(['2:full_name', '2:phone']);
      expect(await prisma.member.count({ where: { phone: '+249914000001' } })).toBe(0);
      expect(await prisma.outboxEvent.count({ where: { eventType: 'operations.members.imported', aggregateId: ids.b1 } })).toBe(0);

      const good = 'full_name,phone,plan_name,start_date,end_date,opening_balance\nعلي,+249914000001,شهري,2026-12-01,2026-12-30,2500.00\nمنى,+249914000002,,,,\n';
      const dry = await as(tok.manager).post('/imports/members', { branchId: ids.b1, dryRun: true, csv: good }).expect(200);
      expect(dry.body).toMatchObject({ ok: true, imported: 0, summary: { rows: 2, withSubscription: 1, openingBalanceTotal: '2500.00' } });
      expect(await prisma.outboxEvent.count({ where: { eventType: 'operations.members.imported', aggregateId: ids.b1 } })).toBe(0);
      const done = await as(tok.manager).post('/imports/members', { branchId: ids.b1, dryRun: false, csv: good }).expect(200);
      expect(done.body.imported).toBe(2);
      const importEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'operations.members.imported', aggregateId: ids.b1 },
      });
      expect(importEvent).toMatchObject({ aggregateType: 'branch', branchId: ids.b1, currency: 'SDG' });
      expect(importEvent.payload).toMatchObject({
        branchId: ids.b1, importedCount: 2, withSubscription: 1,
        openingBalanceTotal: '2500.00', currency: 'SDG',
      });
      const serializedImportEvent = JSON.stringify(importEvent.payload);
      expect(serializedImportEvent).not.toContain('+249914000001');
      expect(serializedImportEvent).not.toContain('علي');
      expect(serializedImportEvent).not.toContain('منى');
      const debtors = await as(tok.manager).get('/reports/debtors').expect(200);
      expect(debtors.body).toEqual([expect.objectContaining({ balance: '2500.00' })]);
      await as(tok.rec1).post('/imports/members', { branchId: ids.b1, dryRun: true, csv: good }).expect(403);
    });

    it('audit rows carry the actor roles and the request id', async () => {
      const res = await as(tok.rec1).post('/members', { fullName: 'تدقيق', phone: '+249915000001', homeBranchId: ids.b1 }).set('X-Request-Id', 'trace-abc-123').expect(201);
      expect(res.headers['x-request-id']).toBe('trace-abc-123');
      const row = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_CREATED', entityId: res.body.id } });
      expect(row).toMatchObject({ requestId: 'trace-abc-123', actorRoles: ['RECEPTIONIST'], branchId: ids.b1 });
      const logs = await as(tok.manager).get(`/audit-logs?entity=member&entityId=${res.body.id}&page=1&pageSize=1`).expect(200);
      expect(logs.body).toMatchObject({ total: 1, page: 1, pageSize: 1 });
      expect(logs.body.items).toHaveLength(1);
      await as(tok.manager).get(`/audit-logs?branchId=${ids.b2}`).expect(403);

      // An entityId filter must never bypass the caller's branch scope.
      const otherBranchManager = await staffWithToken(app, prisma, '+249900000099', [
        { role: 'BRANCH_MANAGER', branchId: ids.b2 },
      ]);
      const auditCountBeforeReads = await prisma.auditLog.count();
      const hiddenFromOtherBranch = await as(otherBranchManager.token)
        .get(`/audit-logs?entity=member&entityId=${res.body.id}&page=1&pageSize=10`)
        .expect(200);
      expect(hiddenFromOtherBranch.body).toMatchObject({ total: 0, page: 1, pageSize: 10, items: [] });

      const visibleToHomeBranch = await as(tok.manager)
        .get(`/audit-logs?entity=member&entityId=${res.body.id}&page=1&pageSize=10`)
        .expect(200);
      expect(visibleToHomeBranch.body).toMatchObject({ total: 1, items: [expect.objectContaining({
        entity: 'member', entityId: res.body.id, branchId: ids.b1,
      })] });

      const visibleToOwner = await as(tok.owner)
        .get(`/audit-logs?entity=member&entityId=${res.body.id}&page=1&pageSize=10`)
        .expect(200);
      expect(visibleToOwner.body).toMatchObject({ total: 1, items: [expect.objectContaining({
        entity: 'member', entityId: res.body.id, branchId: ids.b1,
      })] });
      expect(await prisma.auditLog.count()).toBe(auditCountBeforeReads); // audit reads are side-effect free
    });
    it('keeps member balances, statements and debtor reports separate by currency', async () => {
      const usdBranch = await as(tok.owner).post('/branches', { code: 'USD1', name: 'USD branch', currency: 'USD' }).expect(201);
      const usdPlan = await as(tok.owner).post('/plans', {
        branchId: usdBranch.body.id, name: 'USD monthly', durationDays: 30, price: '100.00', currency: 'USD', access: 'HOME_BRANCH',
      }).expect(201);
      const member = await as(tok.owner).post('/members', {
        fullName: 'Multi-currency member', phone: '+249917000001', homeBranchId: ids.b1,
      }).expect(201);
      const sdgSale = await as(tok.owner).post('/subscriptions', { memberId: member.body.id, planId: ids.monthly, branchId: ids.b1 }, idem()).expect(201);
      const usdSale = await as(tok.owner).post('/subscriptions', { memberId: member.body.id, planId: usdPlan.body.id, branchId: usdBranch.body.id }, idem()).expect(201);
      expect(sdgSale.body).toMatchObject({ balance: '15000.00', balanceCurrency: 'SDG' });
      expect(usdSale.body).toMatchObject({ balance: '100.00', balanceCurrency: 'USD' });
      const details = await as(tok.owner).get(`/members/${member.body.id}`).expect(200);
      expect(details.body).toMatchObject({ balance: '15000.00', balanceCurrency: 'SDG' });

      // Trainers retain operational member-profile access but never receive financial fields or routes.
      const trainerProfile = await as(tok.trainer1).get(`/members/${member.body.id}`).expect(200);
      expect(trainerProfile.body).toMatchObject({
        id: member.body.id,
        fullName: 'Multi-currency member',
        status: 'ACTIVE',
      });
      expect(trainerProfile.body).not.toHaveProperty('balance');
      expect(trainerProfile.body).not.toHaveProperty('balanceCurrency');
      expect(trainerProfile.body.subscriptions[0]).not.toHaveProperty('price');
      expect(trainerProfile.body.subscriptions[0]).not.toHaveProperty('currency');
      await as(tok.trainer1).get(`/members/${member.body.id}/statement`).expect(403);
      await as(tok.trainer1).get(`/subscriptions/${sdgSale.body.id}`).expect(403);

      // Reception retains the explicitly granted member-finance read access.
      const receptionistProfile = await as(tok.rec1).get(`/members/${member.body.id}`).expect(200);
      expect(receptionistProfile.body).toHaveProperty('balance', '15000.00');
      expect(receptionistProfile.body.subscriptions[0]).toHaveProperty('price');
      const statement = await as(tok.owner).get(`/members/${member.body.id}/statement`).expect(200);
      const statementByCurrency = new Map<string, string>();
      for (const row of statement.body) statementByCurrency.set(row.currency, row.balance);
      expect(statementByCurrency.get('SDG')).toBe('15000.00');
      expect(statementByCurrency.get('USD')).toBe('100.00');

      // Branch-scoped staff can see only ledger lines posted in their own branch scope.
      const managerStatement = await as(tok.manager).get(`/members/${member.body.id}/statement`).expect(200);
      expect(managerStatement.body.length).toBeGreaterThan(0);
      expect(managerStatement.body.every((row: { branchId: string; currency: string }) =>
        row.branchId === ids.b1 && row.currency === 'SDG')).toBe(true);

      const invoices = await as(tok.owner).get(`/invoices?memberId=${member.body.id}&page=1&pageSize=50`).expect(200);
      const usdInvoice = invoices.body.items.find((invoice: { currency: string }) => invoice.currency === 'USD');
      expect(usdInvoice).toBeDefined();
      const paymentCountBeforeInvalidLinks = await prisma.payment.count({ where: { memberId: member.body.id } });

      // A subscription in USD cannot be attached to a payment posted in an SDG branch.
      await as(tok.owner).post('/payments', {
        memberId: member.body.id, branchId: ids.b1, amount: '10.00', method: 'CARD', subscriptionId: usdSale.body.id,
      }, idem()).expect(400);

      // An SDG subscription cannot be paired with an invoice from the member's USD subscription.
      await as(tok.owner).post('/payments', {
        memberId: member.body.id, branchId: ids.b1, amount: '10.00', method: 'CARD',
        subscriptionId: sdgSale.body.id, invoiceId: usdInvoice.id,
      }, idem()).expect(400);
      expect(await prisma.payment.count({ where: { memberId: member.body.id } })).toBe(paymentCountBeforeInvalidLinks);

      const debtors = await as(tok.owner).get('/reports/debtors').expect(200);
      const debts = debtors.body.filter((row: { member: { id: string } }) => row.member.id === member.body.id);
      expect(debts.map((row: { currency: string; balance: string }) => [row.currency, row.balance]).sort())
        .toEqual([['SDG', '15000.00'], ['USD', '100.00']]);
      const managerDebtors = await as(tok.manager).get('/reports/debtors').expect(200);
      const managerDebts = managerDebtors.body.filter((row: { member: { id: string } }) => row.member.id === member.body.id);
      expect(managerDebts.map((row: { currency: string; balance: string }) => [row.currency, row.balance]))
        .toEqual([['SDG', '15000.00']]); // USD ledger activity was posted in a branch outside the manager's scope.
      const paid = await as(tok.owner).post('/payments', {
        memberId: member.body.id, branchId: usdBranch.body.id, amount: '125.00', method: 'CARD',
      }, idem()).expect(201);
      expect(paid.body).toMatchObject({ memberBalance: '-25.00', memberBalanceCurrency: 'USD' });
      const after = await as(tok.owner).get(`/members/${member.body.id}`).expect(200);
      expect(after.body.balance).toBe('15000.00');
    });

  });

  describe('invoice allocation', () => {
    it('allocates FIFO, preserves excess credit and rejects repeat over-allocation', async () => {
      const member = await as(tok.rec1).post('/members', {
        fullName: 'عضو تخصيص الفواتير',
        phone: '+249916000077',
        homeBranchId: ids.b1,
      }).expect(201);
      await as(tok.rec1).post('/subscriptions', { memberId: member.body.id, planId: ids.monthly, branchId: ids.b1 }, idem()).expect(201);
      await as(tok.rec1).post('/subscriptions', { memberId: member.body.id, planId: ids.monthly, branchId: ids.b1 }, idem()).expect(201);
      const invoices = await as(tok.rec1).get('/invoices?memberId=' + member.body.id + '&page=1&pageSize=1').expect(200);
      const invoicesPage2 = await as(tok.rec1).get('/invoices?memberId=' + member.body.id + '&page=2&pageSize=1').expect(200);
      expect(invoices.body).toMatchObject({ total: 2, page: 1, pageSize: 1 });
      expect(invoicesPage2.body).toMatchObject({ total: 2, page: 2, pageSize: 1 });
      expect(invoices.body.items).toHaveLength(1);
      expect(invoicesPage2.body.items).toHaveLength(1);
      expect(invoices.body.items[0].id).not.toBe(invoicesPage2.body.items[0].id);
      const paid = await as(tok.rec1).post('/payments', {
        memberId: member.body.id, branchId: ids.b1, amount: '30000.00', method: 'CARD',
      }, idem()).expect(201);
      expect(paid.body.allocations).toHaveLength(2);
      expect(paid.body).toMatchObject({ unallocatedAmount: '0.00', memberBalance: '0.00', memberBalanceCurrency: 'SDG' });
      const paymentDetail = await as(tok.rec1).get(`/payments/${paid.body.id}`).expect(200);
      expect(paymentDetail.body).toMatchObject({ unallocatedAmount: '0.00', unallocatedCurrency: 'SDG' });
      expect(paymentDetail.body.allocations).toHaveLength(2);
      const allInvoiceItems = [...invoices.body.items, ...invoicesPage2.body.items];
      const details = await Promise.all(allInvoiceItems.map((invoice: { id: string }) =>
        as(tok.rec1).get('/invoices/' + invoice.id).expect(200),
      ));
      expect(details.map((detail) => detail.body.outstanding)).toEqual(['0.00', '0.00']);
      await as(tok.rec1).post('/payments/' + paid.body.id + '/allocations', {}, idem()).expect(403);
      await as(tok.accountant).post('/payments/' + paid.body.id + '/allocations', {}, idem()).expect(409);
      const allocationId = paid.body.allocations[0].id;
      // Branch 2 finance staff cannot allocate against a branch 1 payment or reverse its allocation by direct ID.
      const paymentBeforeDeniedAllocation = await prisma.payment.findUniqueOrThrow({ where: { id: paid.body.id } });
      const allocationBeforeDenied = await prisma.paymentAllocation.findUniqueOrThrow({ where: { id: allocationId } });
      const invoiceBeforeDeniedAllocation = await prisma.invoice.findUniqueOrThrow({ where: { id: paid.body.allocations[0].invoiceId } });
      const beforeDeniedAllocation = {
        payments: await prisma.payment.count(),
        allocations: await prisma.paymentAllocation.count(),
        journalEntries: await prisma.journalEntry.count(),
        journalLines: await prisma.journalLine.count(),
        auditLogs: await prisma.auditLog.count(),
        outboxEvents: await prisma.outboxEvent.count(),
      };
      await as(tok.accountant2).post(`/payments/${paid.body.id}/allocations`, {}, idem()).expect(404);
      await as(tok.accountant2).post('/payment-allocations/' + allocationId + '/reverse', {}, idem()).expect(404);
      expect(await prisma.paymentAllocation.findUniqueOrThrow({ where: { id: allocationId } })).toEqual(allocationBeforeDenied);
      expect(await prisma.payment.findUniqueOrThrow({ where: { id: paid.body.id } })).toEqual(paymentBeforeDeniedAllocation);
      expect(await prisma.invoice.findUniqueOrThrow({ where: { id: paid.body.allocations[0].invoiceId } })).toEqual(invoiceBeforeDeniedAllocation);
      expect(await prisma.payment.count()).toBe(beforeDeniedAllocation.payments);
      expect(await prisma.paymentAllocation.count()).toBe(beforeDeniedAllocation.allocations);
      expect(await prisma.journalEntry.count()).toBe(beforeDeniedAllocation.journalEntries);
      expect(await prisma.journalLine.count()).toBe(beforeDeniedAllocation.journalLines);
      expect(await prisma.auditLog.count()).toBe(beforeDeniedAllocation.auditLogs);
      expect(await prisma.outboxEvent.count()).toBe(beforeDeniedAllocation.outboxEvents);

      await as(tok.accountant).post('/payment-allocations/' + allocationId + '/reverse', {}, idem()).expect(200);
      const reversalEvent = await prisma.outboxEvent.findFirstOrThrow({
        where: { eventType: 'finance.payment.allocation_reversed', aggregateId: paid.body.id },
      });
      expect(reversalEvent.payload).toMatchObject({
        allocationId, paymentId: paid.body.id, invoiceId: paid.body.allocations[0].invoiceId,
        amount: paid.body.allocations[0].amount, currency: 'SDG',
      });
      const reversalAudit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'PAYMENT_ALLOCATION_REVERSED', entityId: allocationId },
      });
      expect(reversalAudit).toMatchObject({ entity: 'payment_allocation', branchId: ids.b1 });
    });

    it('cannot allocate a branch 1 payment to a branch 2 invoice by supplying its ID', async () => {
      const member = await as(tok.rec1).post('/members', {
        fullName: 'Cross-branch invoice allocation member',
        phone: '+249916000081',
        homeBranchId: ids.b1,
      }).expect(201);
      const foreignPlan = await as(tok.owner).post('/plans', {
        branchId: ids.b2, name: 'Branch 2 allocation target', durationDays: 30, price: '2000.00', access: 'HOME_BRANCH',
      }).expect(201);
      const foreignSubscription = await as(tok.owner).post('/subscriptions', {
        memberId: member.body.id, planId: foreignPlan.body.id, branchId: ids.b2,
      }, idem()).expect(201);
      const foreignInvoice = await prisma.invoice.findFirstOrThrow({
        where: { lines: { some: { subscriptionId: foreignSubscription.body.id } } },
        select: { id: true },
      });
      const payment = await as(tok.accountant1).post('/payments', {
        memberId: member.body.id, branchId: ids.b1, amount: '1000.00', method: 'CARD',
      }, idem()).expect(201);

      const paymentBeforeDeniedCrossBranchAllocation = await prisma.payment.findUniqueOrThrow({ where: { id: payment.body.id } });
      const invoiceBeforeDeniedCrossBranchAllocation = await prisma.invoice.findUniqueOrThrow({ where: { id: foreignInvoice.id } });
      const before = {
        allocations: await prisma.paymentAllocation.count(),
        journalEntries: await prisma.journalEntry.count(),
        journalLines: await prisma.journalLine.count(),
        auditLogs: await prisma.auditLog.count(),
        outboxEvents: await prisma.outboxEvent.count(),
      };
      await as(tok.accountant1).post(`/payments/${payment.body.id}/allocations`, {
        invoiceId: foreignInvoice.id,
      }, idem()).expect(404);
      expect(await prisma.paymentAllocation.count()).toBe(before.allocations);
      expect(await prisma.journalEntry.count()).toBe(before.journalEntries);
      expect(await prisma.journalLine.count()).toBe(before.journalLines);
      expect(await prisma.auditLog.count()).toBe(before.auditLogs);
      expect(await prisma.outboxEvent.count()).toBe(before.outboxEvents);
      expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.body.id } })).toEqual(paymentBeforeDeniedCrossBranchAllocation);
      expect(await prisma.invoice.findUniqueOrThrow({ where: { id: foreignInvoice.id } })).toEqual(invoiceBeforeDeniedCrossBranchAllocation);
      expect((await as(tok.accountant1).get(`/payments/${payment.body.id}`).expect(200)).body.unallocatedAmount).toBe('1000.00');
    });

    it('subscription-linked payment allocates only to the matching subscription invoice', async () => {
      const member = await as(tok.rec1).post('/members', {
        fullName: 'عضو ربط الدفعة بالاشتراك',
        phone: '+249916000079',
        homeBranchId: ids.b1,
      }).expect(201);
      const first = await as(tok.rec1).post('/subscriptions', {
        memberId: member.body.id, planId: ids.monthly, branchId: ids.b1,
      }, idem()).expect(201);
      const second = await as(tok.rec1).post('/subscriptions', {
        memberId: member.body.id, planId: ids.monthly, branchId: ids.b1,
      }, idem()).expect(201);
      const firstInvoice = await prisma.invoice.findFirstOrThrow({
        where: { lines: { some: { subscriptionId: first.body.id } } },
        select: { id: true },
      });
      const secondInvoice = await prisma.invoice.findFirstOrThrow({
        where: { lines: { some: { subscriptionId: second.body.id } } },
        select: { id: true },
      });

      const paid = await as(tok.rec1).post('/payments', {
        memberId: member.body.id,
        branchId: ids.b1,
        amount: '15000.00',
        method: 'CARD',
        subscriptionId: second.body.id,
      }, idem()).expect(201);

      expect(paid.body.allocations).toEqual([
        expect.objectContaining({ invoiceId: secondInvoice.id, amount: '15000.00' }),
      ]);
      const firstDetail = await as(tok.rec1).get(`/invoices/${firstInvoice.id}`).expect(200);
      const secondDetail = await as(tok.rec1).get(`/invoices/${secondInvoice.id}`).expect(200);
      expect(firstDetail.body.outstanding).toBe('15000.00');
      expect(secondDetail.body.outstanding).toBe('0.00');
    });

    it('keeps excess payment as member credit without mixing currencies', async () => {
      const member = await as(tok.rec1).post('/members', {
        fullName: 'عضو رصيد زائد',
        phone: '+249916000078',
        homeBranchId: ids.b1,
      }).expect(201);
      await as(tok.rec1).post('/subscriptions', { memberId: member.body.id, planId: ids.monthly, branchId: ids.b1 }, idem()).expect(201);
      await as(tok.rec1).post('/subscriptions', { memberId: member.body.id, planId: ids.monthly, branchId: ids.b1 }, idem()).expect(201);
      const paid = await as(tok.rec1).post('/payments', {
        memberId: member.body.id, branchId: ids.b1, amount: '35000.00', method: 'CARD',
      }, idem()).expect(201);
      expect(paid.body.allocations).toHaveLength(2);
      expect(paid.body).toMatchObject({ unallocatedAmount: '5000.00', memberBalance: '-5000.00', memberBalanceCurrency: 'SDG' });
      const paymentDetail = await as(tok.rec1).get(`/payments/${paid.body.id}`).expect(200);
      expect(paymentDetail.body).toMatchObject({ unallocatedAmount: '5000.00', unallocatedCurrency: 'SDG' });
      const details = await as(tok.rec1).get('/invoices?memberId=' + member.body.id).expect(200);
      expect(details.body.items.every((invoice: { outstanding: string }) => invoice.outstanding === '0.00')).toBe(true);
    });
  });



  it('lists subscriptions by member home branch, with isolated read permissions and filters', async () => {
    const registerBranch = await as(tok.owner).post('/branches', { code: 'REG1', name: 'فرع سجل الاشتراكات' }).expect(201);
    const registerStaff = await staffWithToken(app, prisma, '+249900009991', [
      { role: 'RECEPTIONIST', branchId: registerBranch.body.id },
    ]);
    const registerPhone = '+249916000099';
    const registerMember = await as(registerStaff.token).post('/members', {
      fullName: 'عضو سجل الاشتراكات',
      phone: registerPhone,
      homeBranchId: registerBranch.body.id,
    }).expect(201);

    const first = await as(tok.owner).post('/subscriptions', {
      memberId: registerMember.body.id, planId: ids.monthly, branchId: ids.b2, startDate: today,
    }, idem()).expect(201);
    const second = await as(tok.owner).post('/subscriptions', {
      memberId: registerMember.body.id, planId: ids.monthly, branchId: ids.b2, startDate: addDays(first.body.endDate, 1),
    }, idem()).expect(201);

    const bothBranchFinanceStaff = await staffWithToken(app, prisma, '+249900009994', [
      { role: 'ACCOUNTANT', branchId: registerBranch.body.id },
      { role: 'ACCOUNTANT', branchId: ids.b2 },
    ]);
    const splitBranchFinanceStaff = await staffWithToken(app, prisma, '+249900009995', [
      { role: 'TRAINER', branchId: registerBranch.body.id },
      { role: 'BRANCH_MANAGER', branchId: ids.b2 },
    ]);

    await http().get('/subscriptions?branchId=' + registerBranch.body.id).expect(401);
    await as(tok.rec2).get('/subscriptions?branchId=' + registerBranch.body.id).expect(403);
    await as(tok.owner).get('/subscriptions?branchId=00000000-0000-4000-8000-000000000001').expect(404);
    await as(tok.owner).get('/subscriptions?branchId=not-a-uuid').expect(400);

    const before = {
      audits: await prisma.auditLog.count(),
      outbox: await prisma.outboxEvent.count(),
      journals: await prisma.journalEntry.count(),
    };
    const registerUrl = '/subscriptions?branchId=' + registerBranch.body.id;
    const register = await as(registerStaff.token).get(registerUrl).expect(200);
    expect(register.body).toMatchObject({ page: 1, pageSize: 50, total: 2 });
    expect(register.body.items).toHaveLength(2);
    const crossSold = register.body.items.find((row: { id: string }) => row.id === second.body.id);
    expect(crossSold).toMatchObject({
      member: {
        id: registerMember.body.id,
        memberNo: registerMember.body.memberNo,
        fullName: 'عضو سجل الاشتراكات',
      },
      plan: { id: ids.monthly, name: 'شهري' },
      soldAtBranchId: ids.b2,
      status: 'ACTIVE',
    });
    expect(crossSold.member).not.toHaveProperty('phone');
    expect(crossSold).not.toHaveProperty('price');
    expect(crossSold).not.toHaveProperty('currency');
    expect(crossSold.state).toBe('UPCOMING');

    const financiallyAuthorized = await as(bothBranchFinanceStaff.token).get(registerUrl).expect(200);
    const authorizedCrossSold = financiallyAuthorized.body.items.find((row: { id: string }) => row.id === second.body.id);
    expect(authorizedCrossSold).toMatchObject({ price: second.body.price, currency: second.body.currency });
    expect(authorizedCrossSold.member).not.toHaveProperty('phone');

    const splitFinancialScope = await as(splitBranchFinanceStaff.token).get(registerUrl).expect(200);
    const splitCrossSold = splitFinancialScope.body.items.find((row: { id: string }) => row.id === second.body.id);
    expect(splitCrossSold).toBeDefined();
    expect(splitCrossSold).not.toHaveProperty('price');
    expect(splitCrossSold).not.toHaveProperty('currency');
    expect(splitCrossSold.member).not.toHaveProperty('phone');

    const otherBranch = await as(tok.rec2).get(
      '/subscriptions?branchId=' + ids.b2 + '&q=' + encodeURIComponent(registerPhone),
    ).expect(200);
    expect(otherBranch.body.total).toBe(0);
    expect(otherBranch.body.items).toEqual([]);

    const byName = await as(registerStaff.token).get(
      registerUrl + '&q=' + encodeURIComponent('عضو سجل الاشتراكات'),
    ).expect(200);
    expect(byName.body.total).toBe(2);
    const byPhone = await as(registerStaff.token).get(
      registerUrl + '&q=' + encodeURIComponent(registerPhone),
    ).expect(200);
    expect(byPhone.body.total).toBe(2);
    const byNumber = await as(registerStaff.token).get(
      registerUrl + '&q=' + registerMember.body.memberNo,
    ).expect(200);
    expect(byNumber.body.total).toBe(2);
    const byStatusAndPlan = await as(registerStaff.token).get(
      registerUrl + '&status=ACTIVE&planId=' + ids.monthly,
    ).expect(200);
    expect(byStatusAndPlan.body.total).toBe(2);
    const byStartDate = await as(registerStaff.token).get(
      registerUrl + '&startDateFrom=' + today + '&startDateTo=' + today,
    ).expect(200);
    expect(byStartDate.body.total).toBe(1);

    const firstPage = await as(registerStaff.token).get(registerUrl + '&page=1&pageSize=1').expect(200);
    const secondPage = await as(registerStaff.token).get(registerUrl + '&page=2&pageSize=1').expect(200);
    expect(firstPage.body).toMatchObject({ page: 1, pageSize: 1, total: 2 });
    expect(secondPage.body).toMatchObject({ page: 2, pageSize: 1, total: 2 });
    expect(firstPage.body.items[0].id).not.toBe(secondPage.body.items[0].id);
    await as(registerStaff.token).get(registerUrl + '&pageSize=101').expect(400);
    await as(registerStaff.token).get(registerUrl + '&status=INVALID').expect(400);
    await as(registerStaff.token).get(registerUrl + '&startDateFrom=2026-02-30').expect(400);
    await as(registerStaff.token).get(registerUrl + '&endDateFrom=2026-12-20&endDateTo=2026-12-01').expect(400);

    const after = {
      audits: await prisma.auditLog.count(),
      outbox: await prisma.outboxEvent.count(),
      journals: await prisma.journalEntry.count(),
    };
    expect(after).toEqual(before); // register reads never write audit, outbox or ledger rows
  });

});
