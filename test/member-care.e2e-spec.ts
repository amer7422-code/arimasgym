import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// MEM-ADD-002: follow-ups, the sport and health profile and their place in the add-member flow.
describe('member follow-ups and health profile (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}, key?: string) => {
      const r = http().post(url).set('Authorization', `Bearer ${token}`);
      return (key ? r.set('Idempotency-Key', key) : r).send(body);
    },
    put: (url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  let phoneSeq = 100;
  const nextPhone = () => `+2499600${String(phoneSeq++).padStart(5, '0')}`;
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249960000001', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'CARE1', name: 'فرع المتابعة' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'CARE2', name: 'فرع آخر' }).expect(201)).body.id;
    const rec = await staffWithToken(app, prisma, '+249960000002', [{ role: 'RECEPTIONIST', branchId: ids.b1 }]);
    tok.rec = rec.token;
    ids.rec = rec.userId;
    tok.trainer = (await staffWithToken(app, prisma, '+249960000003', [{ role: 'TRAINER', branchId: ids.b1 }])).token;
    const recB2 = await staffWithToken(app, prisma, '+249960000004', [{ role: 'RECEPTIONIST', branchId: ids.b2 }]);
    tok.recB2 = recB2.token;
    ids.recB2 = recB2.userId;
    ids.member = (await as(tok.rec).post('/members', { fullName: 'عضو المتابعة', phone: nextPhone(), homeBranchId: ids.b1 }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('plans, lists, completes and reopens a follow-up inside the branch', async () => {
    const created = await as(tok.rec).post(`/members/${ids.member}/follow-ups`, { dueAt: inDays(-1), channel: 'CALL', note: 'اتصال ترحيب', assignedToId: ids.rec }).expect(201);
    expect(created.body).toMatchObject({ memberId: ids.member, branchId: ids.b1, channel: 'CALL', status: 'OPEN', note: 'اتصال ترحيب', assignedTo: { id: ids.rec } });
    await as(tok.rec).post(`/members/${ids.member}/follow-ups`, { dueAt: inDays(5), channel: 'WHATSAPP' }).expect(201);

    const overdue = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&view=overdue`).expect(200);
    expect(overdue.body.items.map((f: { id: string }) => f.id)).toEqual([created.body.id]);
    const upcoming = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&view=upcoming`).expect(200);
    expect(upcoming.body.total).toBe(1);
    const mine = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&mine=true`).expect(200);
    expect(mine.body.total).toBe(1);
    const everyone = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&mine=false`).expect(200);
    expect(everyone.body.total).toBe(2);

    // "Today" holds only what is due today in the branch time zone; yesterday's stays under "overdue".
    const dueToday = await as(tok.rec).post(`/members/${ids.member}/follow-ups`, { dueAt: new Date().toISOString(), channel: 'CALL' }).expect(201);
    const today = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&view=today`).expect(200);
    expect(today.body.items.map((f: { id: string }) => f.id)).toEqual([dueToday.body.id]);
    const overdueAgain = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&view=overdue`).expect(200);
    expect(overdueAgain.body.items.map((f: { id: string }) => f.id)).toEqual([created.body.id]);

    const done = await as(tok.rec).patch(`/member-follow-ups/${created.body.id}`, { status: 'DONE', outcome: 'سيحضر غدًا' }).expect(200);
    expect(done.body).toMatchObject({ status: 'DONE', outcome: 'سيحضر غدًا', doneBy: { id: ids.rec } });
    expect(done.body.doneAt).toEqual(expect.any(String));
    const closed = await as(tok.rec).get(`/member-follow-ups?branchId=${ids.b1}&view=closed`).expect(200);
    expect(closed.body.total).toBe(1);
    const reopened = await as(tok.rec).patch(`/member-follow-ups/${created.body.id}`, { status: 'OPEN' }).expect(200);
    expect(reopened.body).toMatchObject({ status: 'OPEN', doneAt: null, doneBy: null });

    const forMember = await as(tok.rec).get(`/members/${ids.member}/follow-ups`).expect(200);
    expect(forMember.body).toHaveLength(3);
    const audit = await prisma.auditLog.findMany({ where: { entity: 'member_follow_up' }, select: { action: true } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['MEMBER_FOLLOW_UP_CREATED', 'MEMBER_FOLLOW_UP_DONE', 'MEMBER_FOLLOW_UP_UPDATED']));
  });

  it('keeps follow-ups to the branch and to staff with the permission', async () => {
    await as(tok.rec).post(`/members/${ids.member}/follow-ups`, { dueAt: inDays(1), channel: 'VISIT', assignedToId: ids.recB2 }).expect(400);
    await as(tok.rec).post(`/members/${ids.member}/follow-ups`, { dueAt: inDays(1), channel: 'FAX' }).expect(400);
    await as(tok.recB2).post(`/members/${ids.member}/follow-ups`, { dueAt: inDays(1), channel: 'CALL' }).expect(404);
    await as(tok.recB2).get(`/member-follow-ups?branchId=${ids.b1}`).expect(403);
    await as(tok.trainer).get(`/member-follow-ups?branchId=${ids.b1}`).expect(403);
    await as(tok.trainer).post(`/members/${ids.member}/follow-ups`, { dueAt: inDays(1), channel: 'CALL' }).expect(403);
  });

  it('gives every member a permanent code card with a QR code and a barcode of the membership number', async () => {
    const other = (await as(tok.rec).post('/members', { fullName: 'عضو ثانٍ', phone: nextPhone(), homeBranchId: ids.b1 }).expect(201)).body;
    const first = await as(tok.rec).get(`/members/${ids.member}/member-code`).expect(200);
    const second = await as(tok.trainer).get(`/members/${other.id}/member-code`).expect(200);
    const stored = await prisma.member.findUniqueOrThrow({ where: { id: ids.member }, select: { memberNo: true } });
    expect(first.body).toMatchObject({ memberNo: stored.memberNo, code: String(stored.memberNo) });
    expect(first.body.imageDataUrl).toMatch(/^data:image\/png;base64,iVBOR/);
    expect(second.body.code).not.toBe(first.body.code);
    // The same member gets the same code every time.
    expect((await as(tok.owner).get(`/members/${ids.member}/member-code`).expect(200)).body.code).toBe(first.body.code);
    await as(tok.recB2).get(`/members/${ids.member}/member-code`).expect(404);
  });

  it('keeps the health profile behind its own permissions and leaves values out of the audit log', async () => {
    const empty = await as(tok.owner).get(`/members/${ids.member}/health-profile`).expect(200);
    expect(empty.body).toMatchObject({ answered: 0, total: 11, healthQuestionsAnswered: false, updatedAt: null });

    const saved = await as(tok.owner).put(`/members/${ids.member}/health-profile`, {
      goal: 'LOSE_WEIGHT', fitnessLevel: 'BEGINNER', heightCm: 175, weightKg: '82.5',
      injuries: 'لا يوجد', medicalConditions: 'ربو خفيف', medications: 'لا يوجد', allergies: 'لا يوجد', doctorClearance: true,
    }).expect(200);
    expect(saved.body).toMatchObject({ goal: 'LOSE_WEIGHT', weightKg: '82.5', answered: 9, healthQuestionsAnswered: true });
    const cleared = await as(tok.owner).put(`/members/${ids.member}/health-profile`, { medicalConditions: '  ', daysPerWeek: 3 }).expect(200);
    expect(cleared.body).toMatchObject({ medicalConditions: null, daysPerWeek: 3, answered: 9, healthQuestionsAnswered: false });

    await as(tok.owner).put(`/members/${ids.member}/health-profile`, { daysPerWeek: 9 }).expect(400);
    await as(tok.rec).get(`/members/${ids.member}/health-profile`).expect(403);
    await as(tok.rec).put(`/members/${ids.member}/health-profile`, { goal: 'FITNESS' }).expect(403);
    await as(tok.trainer).get(`/members/${ids.member}/health-profile`).expect(403);

    const audit = await prisma.auditLog.findMany({ where: { action: 'MEMBER_HEALTH_PROFILE_UPDATED' } });
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit.map((a) => a.data))).not.toContain('ربو');
    expect(audit[0].data).toMatchObject({ changedFieldNames: expect.arrayContaining(['medicalConditions']) });
  });

  it('saves a follow-up, a health profile and trainer preferences with the new member', async () => {
    const options = await as(tok.owner).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(options.body.settings).toMatchObject({ healthProfileMode: 'OPTIONAL', defaultFollowUpDays: null, helpVideoUrl: null, trainerCapacity: 40 });
    expect(options.body.capabilities).toMatchObject({ canFollowUp: true, canWriteHealth: true });
    const recOptions = await as(tok.rec).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(recOptions.body.capabilities).toMatchObject({ canFollowUp: true, canWriteHealth: false });

    const res = await as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: { fullName: 'عضو بملف صحي', phone: nextPhone() },
      followUp: { dueAt: inDays(3), channel: 'WHATSAPP', note: 'سؤال عن التجربة' },
      healthProfile: { goal: 'FITNESS', injuries: 'لا يوجد', medicalConditions: 'لا يوجد', medications: 'لا يوجد', allergies: 'لا يوجد', doctorClearance: true },
    }, idem()).expect(201);
    expect(res.body.followUpId).toEqual(expect.any(String));
    expect(res.body.healthProfile).toEqual({ answered: 6, total: 11 });

    // Reception may plan a follow-up but not write health data.
    await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: { fullName: 'عضو آخر', phone: nextPhone() }, healthProfile: { goal: 'FITNESS' },
    }, idem()).expect(403);
  });

  it('applies the health profile, follow-up, video and trainer capacity settings', async () => {
    await as(tok.owner).put('/subscription-settings', { healthProfileMode: 'SOMETIMES' }).expect(400);
    await as(tok.owner).put('/subscription-settings', { helpVideoUrl: 'http://example.com/v' }).expect(400);
    const set = await as(tok.owner).put('/subscription-settings', {
      healthProfileMode: 'REQUIRED', defaultFollowUpDays: 7, helpVideoUrl: 'https://example.com/how-to', trainerCapacity: 1,
    }).expect(200);
    expect(set.body).toMatchObject({ healthProfileMode: 'REQUIRED', defaultFollowUpDays: 7, helpVideoUrl: 'https://example.com/how-to', trainerCapacity: 1 });

    const missing = await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: { fullName: 'بلا ملف صحي', phone: nextPhone() } }, idem()).expect(400);
    expect(JSON.stringify(missing.body)).toContain('health');
    await as(tok.owner).post('/enrollments', {
      branchId: ids.b1, member: { fullName: 'بملف صحي كامل', phone: nextPhone() },
      healthProfile: { injuries: 'لا يوجد', medicalConditions: 'لا يوجد', medications: 'لا يوجد', allergies: 'لا يوجد', doctorClearance: false },
    }, idem()).expect(201);

    await as(tok.owner).put('/subscription-settings', { healthProfileMode: 'OFF', helpVideoUrl: '' }).expect(200);
    await as(tok.owner).post('/enrollments', {
      branchId: ids.b1, member: { fullName: 'ملف صحي مغلق', phone: nextPhone() }, healthProfile: { goal: 'FITNESS' },
    }, idem()).expect(400);
    const off = await as(tok.owner).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(off.body.settings.helpVideoUrl).toBeNull();
    await as(tok.owner).put('/subscription-settings', { healthProfileMode: 'OPTIONAL', defaultFollowUpDays: null, trainerCapacity: 40 }).expect(200);
  });
});
