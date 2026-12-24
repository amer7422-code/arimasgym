import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { InstalmentFollowUpsService } from '../src/subscriptions/instalment-follow-ups.service';
import { SubscriptionStartService } from '../src/subscriptions/subscription-start.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// MEM-ADD-003: edit, seller change, suspend and resume, backdated freeze and the expiring list.
describe('subscription actions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = '';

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
  const nextPhone = () => `+2499610${String(phoneSeq++).padStart(5, '0')}`;
  const newMember = async (name: string) =>
    (await as(tok.rec).post('/members', { fullName: name, phone: nextPhone(), homeBranchId: ids.b1 }).expect(201)).body.id as string;
  const sell = async (memberId: string, startDate?: string) =>
    (await as(tok.owner).post('/subscriptions', { memberId, planId: ids.plan, branchId: ids.b1, ...(startDate ? { startDate } : {}) }, idem()).expect(201)).body;
  const entered = (memberId: string, subscriptionId: string, decidedAt = new Date()) =>
    prisma.accessDecision.create({ data: { branchId: ids.b1, memberId, subscriptionId, method: 'MANUAL', result: 'ALLOWED', reason: 'OK', decidedAt } });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249961000001', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'ACT1', name: 'فرع الإجراءات' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'ACT2', name: 'فرع آخر' }).expect(201)).body.id;
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: ids.b1 } });
    today = todayIn(branch.timezone);
    const rec = await staffWithToken(app, prisma, '+249961000002', [{ role: 'RECEPTIONIST', branchId: ids.b1 }]);
    tok.rec = rec.token;
    ids.rec = rec.userId;
    const manager = await staffWithToken(app, prisma, '+249961000003', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }]);
    tok.manager = manager.token;
    ids.manager = manager.userId;
    const trainer = await staffWithToken(app, prisma, '+249961000004', [{ role: 'TRAINER', branchId: ids.b1 }]);
    ids.trainer = trainer.userId;
    tok.trainer = trainer.token;
    ids.otherTrainer = (await staffWithToken(app, prisma, '+249961000005', [{ role: 'TRAINER', branchId: ids.b2 }])).userId;
    tok.recB2 = (await staffWithToken(app, prisma, '+249961000006', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).token;
    ids.plan = (await as(tok.owner).post('/plans', { name: 'شهري', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', maxFreezeDays: 14 }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('edits trainer, source, preferences and note, and keeps them branch-bound', async () => {
    const member = await newMember('عضو التعديل');
    const sub = await sell(member);
    await as(tok.rec).patch(`/subscriptions/${sub.id}`, { source: 'واتساب' }).expect(403);
    const edited = await as(tok.manager).patch(`/subscriptions/${sub.id}`, {
      trainerId: ids.trainer, source: ' واتساب ', preferredTime: 'EVENING', trainerNote: 'يفضّل التمارين الخفيفة',
    }).expect(200);
    expect(edited.body).toMatchObject({ trainerId: ids.trainer, source: 'واتساب', preferredTime: 'EVENING', trainerNote: 'يفضّل التمارين الخفيفة' });
    // The edit screen reads these from the member profile, which needs only member.read, not member.finance.read.
    const profile = await as(tok.trainer).get(`/members/${member}`).expect(200);
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === sub.id)).toMatchObject({
      trainerId: ids.trainer, source: 'واتساب', preferredTime: 'EVENING', trainerNote: 'يفضّل التمارين الخفيفة', sellerId: expect.any(String),
    });
    expect(profile.body.subscriptions[0].price).toBeUndefined();
    await as(tok.manager).patch(`/subscriptions/${sub.id}`, { trainerId: ids.otherTrainer }).expect(400);
    const cleared = await as(tok.manager).patch(`/subscriptions/${sub.id}`, { trainerId: null, preferredTime: null }).expect(200);
    expect(cleared.body).toMatchObject({ trainerId: null, preferredTime: null });
    const audit = await prisma.auditLog.findFirst({ where: { action: 'SUBSCRIPTION_EDITED', entityId: sub.id }, orderBy: { createdAt: 'asc' } });
    expect(audit?.data).toMatchObject({ trainerId: ids.trainer, source: 'واتساب', trainerNoteChanged: true });
  });

  it('moves the start date only with a reason and only before first use', async () => {
    const member = await newMember('عضو تأجيل البداية');
    const sub = await sell(member);
    const later = addDays(today, 3);
    await as(tok.manager).patch(`/subscriptions/${sub.id}`, { startDate: later }).expect(400);
    const moved = await as(tok.manager).patch(`/subscriptions/${sub.id}`, { startDate: later, reason: 'سفر العضو' }).expect(200);
    expect(moved.body).toMatchObject({ startDate: later, endDate: addDays(later, 29), state: 'UPCOMING' });
    expect(await prisma.outboxEvent.count({ where: { eventType: 'membership.subscription.rescheduled', aggregateId: sub.id } })).toBe(1);

    const used = await sell(await newMember('عضو حضر'));
    await entered(used.memberId, used.id);
    await as(tok.manager).patch(`/subscriptions/${used.id}`, { startDate: addDays(today, 2), reason: 'تأجيل' }).expect(409);
  });

  it('changes the seller with a reason, only to staff of the branch', async () => {
    const sub = await sell(await newMember('عضو البائع'));
    expect(sub.sellerId).toBe(ids.owner);
    await as(tok.rec).post(`/subscriptions/${sub.id}/seller`, { sellerId: ids.rec, reason: 'البيع تم بواسطتها' }).expect(403);
    await as(tok.manager).post(`/subscriptions/${sub.id}/seller`, { sellerId: ids.otherTrainer, reason: 'خطأ' }).expect(400);
    const changed = await as(tok.manager).post(`/subscriptions/${sub.id}/seller`, { sellerId: ids.rec, reason: 'البيع تم بواسطتها' }).expect(200);
    expect(changed.body.sellerId).toBe(ids.rec);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'SUBSCRIPTION_SELLER_CHANGED', entityId: sub.id } });
    expect(audit?.data).toMatchObject({ from: ids.owner, to: ids.rec, reason: 'البيع تم بواسطتها' });
  });

  it('suspends and resumes; a suspended subscription opens no door and keeps its dates', async () => {
    const member = await newMember('عضو الإيقاف');
    const sub = await sell(member);
    await as(tok.rec).post(`/subscriptions/${sub.id}/suspend`, { reason: 'مخالفة' }).expect(403);
    await as(tok.manager).post(`/subscriptions/${sub.id}/suspend`, {}).expect(400);
    const suspended = await as(tok.manager).post(`/subscriptions/${sub.id}/suspend`, { reason: 'مخالفة اللوائح' }).expect(200);
    expect(suspended.body).toMatchObject({ state: 'SUSPENDED', startDate: sub.startDate, endDate: sub.endDate });
    await as(tok.manager).post(`/subscriptions/${sub.id}/suspend`, { reason: 'مرة ثانية' }).expect(409);
    await as(tok.manager).post(`/subscriptions/${sub.id}/freeze`, {}).expect(409);

    await as(tok.owner).post('/payments', { memberId: member, branchId: ids.b1, amount: '15000.00', method: 'BANK_TRANSFER' }, idem()).expect(201);
    const door = await as(tok.rec).post('/check-ins', { branchId: ids.b1, memberId: member }).expect(201);
    expect(door.body).toMatchObject({ result: 'DENIED', reason: 'NO_VALID_SUBSCRIPTION' });
    const register = await as(tok.rec).get(`/subscriptions?branchId=${ids.b1}&status=SUSPENDED`).expect(200);
    expect(register.body.items.map((r: { id: string }) => r.id)).toContain(sub.id);

    const resumed = await as(tok.manager).post(`/subscriptions/${sub.id}/resume`).expect(200);
    expect(resumed.body.state).toBe('ACTIVE');
    await as(tok.manager).post(`/subscriptions/${sub.id}/resume`).expect(409);
    const open = await as(tok.rec).post('/check-ins', { branchId: ids.b1, memberId: member }).expect(201);
    expect(open.body.result).toBe('ALLOWED');
  });

  it('starts a freeze on an earlier day only with the backdate permission, inside the limit and with no entry since', async () => {
    const sub = await sell(await newMember('عضو تجميد سابق'), addDays(today, -10));
    const threeDaysAgo = addDays(today, -3);
    await as(tok.manager).post(`/subscriptions/${sub.id}/freeze`, { startDate: threeDaysAgo }).expect(403);
    await as(tok.owner).post(`/subscriptions/${sub.id}/freeze`, { startDate: addDays(today, 1) }).expect(400);
    await as(tok.owner).post(`/subscriptions/${sub.id}/freeze`, { startDate: addDays(today, -8) }).expect(400);
    // Access decisions are append-only, so the refused case uses a member of its own.
    const came = await sell(await newMember('عضو حضر بعد اليوم'), addDays(today, -10));
    await entered(came.memberId, came.id, new Date(Date.now() - 86_400_000));
    await as(tok.owner).post(`/subscriptions/${came.id}/freeze`, { startDate: threeDaysAgo }).expect(409);

    const frozen = await as(tok.owner).post(`/subscriptions/${sub.id}/freeze`, { startDate: threeDaysAgo, reason: 'مرض' }).expect(200);
    expect(frozen.body.state).toBe('FROZEN');
    const unfrozen = await as(tok.owner).post(`/subscriptions/${sub.id}/unfreeze`).expect(200);
    expect(unfrozen.body).toMatchObject({ frozenDaysUsed: 3, endDate: addDays(sub.endDate, 3) });

    await as(tok.owner).put('/subscription-settings', { freezeBackdateMaxDays: 2 }).expect(200);
    const other = await sell(await newMember('عضو حد التجميد'), addDays(today, -10));
    await as(tok.owner).post(`/subscriptions/${other.id}/freeze`, { startDate: threeDaysAgo }).expect(400);
    await as(tok.owner).put('/subscription-settings', { freezeBackdateMaxDays: 7 }).expect(200);
  });

  // SUB-FREEZE-01.
  it('applies the freeze rules of the settings, and passes them only with the override permission and a reason', async () => {
    const rules = await as(tok.rec).get('/subscriptions/freeze-rules').expect(200);
    expect(rules.body).toMatchObject({ reasonMode: 'OPTIONAL', maxCount: 0, blockLastDays: 0, minDaysEnabled: false, backdateReasonRequired: false });
    await as(tok.trainer).get('/subscriptions/freeze-rules').expect(403);
    await as(tok.manager).put('/subscription-settings', { freezeMaxCount: 1 }).expect(403);
    await as(tok.owner).put('/subscription-settings', { freezeReasonMode: 'SOMETIMES' }).expect(400);
    const saved = await as(tok.owner)
      .put('/subscription-settings', { freezeReasonMode: 'REQUIRED', freezeReasons: [' سفر ', 'سفر', 'مرض'], freezeMaxCount: 1, freezeBlockLastDays: 5, freezeMinDaysEnabled: true, freezeMinDays: 7, freezeDefaultMaxDays: 21 })
      .expect(200);
    expect(saved.body).toMatchObject({ freezeReasonMode: 'REQUIRED', freezeReasons: ['سفر', 'مرض'], freezeMaxCount: 1, freezeMinDays: 7 });

    // A package created without a freeze limit takes the one from the settings.
    const plan = await as(tok.owner).post('/plans', { name: 'شهري افتراضي', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH' }).expect(201);
    expect(plan.body.maxFreezeDays).toBe(21);

    const sub = await sell(await newMember('عضو قواعد التجميد'), addDays(today, -2));
    await as(tok.manager).post(`/subscriptions/${sub.id}/freeze`, {}).expect(400);
    await as(tok.manager).post(`/subscriptions/${sub.id}/freeze`, { reason: 'سفر' }).expect(200);
    // Unfrozen the same day: the end date stays, and the minimum of 7 days is counted against the allowance.
    const back = await as(tok.manager).post(`/subscriptions/${sub.id}/unfreeze`).expect(200);
    expect(back.body).toMatchObject({ frozenDaysUsed: 7, endDate: sub.endDate });

    // One freeze is the limit; the owner passes it only with an override reason.
    await as(tok.manager).post(`/subscriptions/${sub.id}/freeze`, { reason: 'سفر', overrideReason: 'حالة خاصة' }).expect(409);
    await as(tok.owner).post(`/subscriptions/${sub.id}/freeze`, { reason: 'سفر' }).expect(409);
    await as(tok.owner).post(`/subscriptions/${sub.id}/freeze`, { reason: 'سفر', overrideReason: 'حالة خاصة' }).expect(200);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'SUBSCRIPTION_FROZEN', entityId: sub.id }, orderBy: { createdAt: 'desc' } });
    expect(audit?.data).toMatchObject({ overriddenRules: ['maxCount'], overrideReason: 'حالة خاصة' });
    await as(tok.owner).post(`/subscriptions/${sub.id}/unfreeze`).expect(200);

    // No freeze in the last 5 days of the subscription.
    const ending = await sell(await newMember('عضو آخر الاشتراك'), addDays(today, -27));
    await as(tok.manager).post(`/subscriptions/${ending.id}/freeze`, { reason: 'سفر' }).expect(409);

    await as(tok.owner)
      .put('/subscription-settings', { freezeReasonMode: 'OPTIONAL', freezeMaxCount: 0, freezeBlockLastDays: 0, freezeMinDaysEnabled: false, freezeDefaultMaxDays: 30 })
      .expect(200);
  });

  it('lists subscriptions ending soon, leaving out members who renewed unless asked', async () => {
    const ending = await sell(await newMember('عضو ينتهي قريباً'), addDays(today, -27));
    const renewedMember = await newMember('عضو جدّد');
    const renewedOld = await sell(renewedMember, addDays(today, -28));
    await sell(renewedMember);
    const ended = await sell(await newMember('عضو انتهى'), addDays(today, -31));

    await as(tok.rec).get(`/subscriptions/expiring?branchId=${ids.b1}`).expect(200);
    await as(tok.recB2).get(`/subscriptions/expiring?branchId=${ids.b1}`).expect(403);
    const soon = await as(tok.rec).get(`/subscriptions/expiring?branchId=${ids.b1}&withinDays=3`).expect(200);
    const soonIds = soon.body.items.map((r: { subscriptionId: string }) => r.subscriptionId);
    expect(soonIds).toContain(ending.id);
    expect(soonIds).not.toContain(renewedOld.id);
    expect(soonIds).not.toContain(ended.id);
    expect(soon.body.items.find((r: { subscriptionId: string }) => r.subscriptionId === ending.id)).toMatchObject({ daysLeft: 2, renewed: false, member: { fullName: 'عضو ينتهي قريباً' } });

    const withRenewed = await as(tok.rec).get(`/subscriptions/expiring?branchId=${ids.b1}&withinDays=3&includeRenewed=true`).expect(200);
    expect(withRenewed.body.items.find((r: { subscriptionId: string }) => r.subscriptionId === renewedOld.id)).toMatchObject({ renewed: true });
    const lately = await as(tok.rec).get(`/subscriptions/expiring?branchId=${ids.b1}&withinDays=0&expiredDays=5&includeRenewed=false`).expect(200);
    expect(lately.body.items.find((r: { subscriptionId: string }) => r.subscriptionId === ended.id)).toMatchObject({ daysLeft: -2, state: 'EXPIRED' });

    await as(tok.owner).put('/subscription-settings', { expiringWindowDays: 1 }).expect(200);
    const narrow = await as(tok.rec).get(`/subscriptions/expiring?branchId=${ids.b1}`).expect(200);
    expect(narrow.body.withinDays).toBe(1);
    expect(narrow.body.items.map((r: { subscriptionId: string }) => r.subscriptionId)).not.toContain(ending.id);
  });

  // SUB-TRANSFER-01: transfers between members follow the subscription settings and stay off until turned on.
  it('transfers what is left of a subscription to another member, by the rules of the settings', async () => {
    const giver = await newMember('عضو يحوّل');
    const receiver = await newMember('عضو يستلم');
    const sub = await sell(giver);

    const off = await as(tok.owner).get('/subscriptions/transfer-rules').expect(200);
    expect(off.body).toMatchObject({ enabled: false, feeType: 'FIXED', feeValue: '0.00', feePayer: 'RECEIVER', blockDebt: true });
    await as(tok.rec).get('/subscriptions/transfer-rules').expect(403);
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }).expect(400);
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }, idem()).expect(409);
    await as(tok.rec).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }, idem()).expect(403);

    await as(tok.manager).put('/subscription-settings', { transferEnabled: true }).expect(403);
    await as(tok.owner).put('/subscription-settings', { transferFeeType: 'PERCENT', transferFeeValue: '120' }).expect(400);
    const saved = await as(tok.owner)
      .put('/subscription-settings', { transferEnabled: true, transferFeeType: 'FIXED', transferFeeValue: '2000', transferFeeLocked: true, transferReasonMode: 'REQUIRED', transferReasons: [' سفر ', 'سفر', 'هدية'] })
      .expect(200);
    expect(saved.body).toMatchObject({ transferEnabled: true, transferFeeValue: '2000.00', transferReasons: ['سفر', 'هدية'], transferBlockDebt: true });

    // The giver still owes the sale, so the debt rule refuses it, and only the owner's override passes it.
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver, reason: 'سفر' }, idem()).expect(409);
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }, idem()).expect(400);
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver, reason: 'سفر', fee: '500', overrideReason: 'حالة خاصة' }, idem()).expect(400);
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: giver, reason: 'سفر' }, idem()).expect(400);

    const moved = await as(tok.owner)
      .post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver, reason: 'سفر', overrideReason: 'حالة خاصة' }, idem())
      .expect(200);
    expect(moved.body).toMatchObject({
      fromSubscriptionId: sub.id, fee: '2000.00', feePayerMemberId: receiver, overriddenRules: ['debt'],
      startDate: today, endDate: sub.endDate, toMember: { id: receiver, fullName: 'عضو يستلم' },
    });
    const closed = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } });
    expect(closed.status).toBe('CANCELLED');
    const given = await prisma.subscription.findUniqueOrThrow({ where: { id: moved.body.toSubscriptionId } });
    expect(given).toMatchObject({ memberId: receiver, status: 'ACTIVE' });
    expect(given.price.toFixed(2)).toBe('0.00');

    // The fee is charged to the receiver: revenue on one side, the member's account on the other.
    const entry = await prisma.journalEntry.findFirstOrThrow({ where: { sourceType: 'SUBSCRIPTION_TRANSFER_FEE' }, include: { lines: true } });
    const debit = entry.lines.reduce((sum, l) => sum + Number(l.debit), 0);
    const credit = entry.lines.reduce((sum, l) => sum + Number(l.credit), 0);
    expect(debit).toBe(2000);
    expect(credit).toBe(2000);
    expect(entry.lines.find((l) => Number(l.debit) > 0)?.memberId).toBe(receiver);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'SUBSCRIPTION_TRANSFERRED', entityId: sub.id } });
    expect(audit?.data).toMatchObject({ overriddenRules: ['debt'], overrideReason: 'حالة خاصة' });
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_TRANSFERRED_IN', entityId: receiver } })).toBe(1);
    const events = await prisma.outboxEvent.findMany({ where: { eventType: { startsWith: 'membership.subscription.transferred' } } });
    expect(events.map((e) => e.eventType).sort()).toEqual(['membership.subscription.transferred_in', 'membership.subscription.transferred_out']);

    // Both profiles show where the subscription went.
    const giverProfile = await as(tok.rec).get(`/members/${giver}`).expect(200);
    expect(giverProfile.body.subscriptions.find((s: { id: string }) => s.id === sub.id)).toMatchObject({ transferredTo: { id: receiver } });
    const receiverProfile = await as(tok.rec).get(`/members/${receiver}`).expect(200);
    expect(receiverProfile.body.subscriptions[0]).toMatchObject({ transferredFrom: { id: giver }, transferredTo: null });

    // No transfer back of a subscription that came by transfer, when the settings say so.
    await as(tok.owner).put('/subscription-settings', { transferNoRetransfer: true, transferBlockDebt: false }).expect(200);
    const third = await newMember('عضو ثالث');
    await as(tok.owner).post(`/subscriptions/${moved.body.toSubscriptionId}/transfer`, { toMemberId: third, reason: 'هدية' }, idem()).expect(409);

    await as(tok.owner)
      .put('/subscription-settings', { transferEnabled: false, transferFeeValue: '0', transferFeeLocked: false, transferReasonMode: 'OPTIONAL', transferNoRetransfer: false, transferBlockDebt: true })
      .expect(200);
  });

  // SUB-TRANSFER-02: with approval on, staff without the final approval send a request; two people approve it.
  it('turns a transfer into a request that a first and a final approver accept, and lets it be rejected or withdrawn', async () => {
    const grant = (role: string, permission: string, granted: boolean) => http().put(`/roles/${role}/permissions`)
      .set('Authorization', `Bearer ${tok.owner}`).set('Idempotency-Key', idem())
      .send({ changes: [{ permission, granted }], reason: 'Transfer approval test' });
    await grant('RECEPTIONIST', 'subscription.transfer', true).expect(200);
    await grant('BRANCH_MANAGER', 'subscription.transfer.approve_first', true).expect(200);
    await as(tok.owner)
      .put('/subscription-settings', { transferEnabled: true, transferBlockDebt: false, transferApprovalRequired: true, transferApprovalFirstStep: true })
      .expect(200);

    const giver = await newMember('عضو يطلب التحويل');
    const receiver = await newMember('عضو ينتظر الموافقة');
    const sub = await sell(giver);
    expect((await as(tok.rec).get('/subscriptions/transfer-rules').expect(200)).body).toMatchObject({ approvalRequired: true, approvalFirstStep: true });

    // The desk cannot transfer directly; it sends a request, and only one waits per subscription.
    await as(tok.rec).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }, idem()).expect(409);
    const asked = await as(tok.rec).post(`/subscriptions/${sub.id}/transfer-requests`, { toMemberId: receiver, reason: 'سفر' }, idem()).expect(201);
    expect(asked.body).toMatchObject({ status: 'PENDING_FIRST', subscriptionId: sub.id, toMember: { id: receiver }, transfer: null });
    await as(tok.rec).post(`/subscriptions/${sub.id}/transfer-requests`, { toMemberId: receiver }, idem()).expect(409);
    await as(tok.owner).post(`/subscriptions/${sub.id}/transfer`, { toMemberId: receiver }, idem()).expect(409);
    const profile = await as(tok.rec).get(`/members/${giver}`).expect(200);
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === sub.id).pendingTransfer).toMatchObject({ id: asked.body.id, status: 'PENDING_FIRST' });

    const step = (token: string, act: string, body: object = {}) => as(token).post(`/subscriptions/transfer-requests/${asked.body.id}/${act}`, body, idem());
    await step(tok.rec, 'approve').expect(403);
    const first = await step(tok.manager, 'approve').expect(200);
    expect(first.body).toMatchObject({ status: 'PENDING_FINAL', firstApprovedById: ids.manager });
    // The manager holds only the first approval; the owner's final approval makes the transfer.
    await step(tok.manager, 'approve').expect(403);
    const bell = await http().get('/notifications').set('Authorization', `Bearer ${tok.owner}`).expect(200);
    expect(bell.body.items.some((i: { kind: string; memberId?: string }) => i.kind === 'subscriptions.transfer_pending' && i.memberId === giver)).toBe(true);
    const done = await step(tok.owner, 'approve').expect(200);
    expect(done.body).toMatchObject({ status: 'APPROVED', decidedById: ids.owner, transfer: { fromSubscriptionId: sub.id, toMember: { id: receiver } } });
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('CANCELLED');
    const made = await prisma.subscriptionTransfer.findUniqueOrThrow({ where: { fromSubscriptionId: sub.id } });
    expect(made.createdById).toBe(ids.rec);
    await step(tok.owner, 'approve').expect(409);

    // A rejection needs a reason and never comes from the requester; a withdrawal leaves the subscription as it was.
    const secondGiver = await newMember('عضو يُرفض طلبه');
    const second = await sell(secondGiver);
    const other = await newMember('عضو آخر للطلب');
    const refused = await as(tok.rec).post(`/subscriptions/${second.id}/transfer-requests`, { toMemberId: other, reason: 'هدية' }, idem()).expect(201);
    await as(tok.owner).post(`/subscriptions/transfer-requests/${refused.body.id}/reject`, {}).expect(400);
    await as(tok.rec).post(`/subscriptions/transfer-requests/${refused.body.id}/reject`, { note: 'لا أريد' }).expect(403);
    const rejected = await as(tok.owner).post(`/subscriptions/transfer-requests/${refused.body.id}/reject`, { note: 'الاشتراك لا يُحوَّل' }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'REJECTED', decisionNote: 'الاشتراك لا يُحوَّل' });
    const again = await as(tok.rec).post(`/subscriptions/${second.id}/transfer-requests`, { toMemberId: other, reason: 'هدية' }, idem()).expect(201);
    expect((await as(tok.rec).post(`/subscriptions/transfer-requests/${again.body.id}/cancel`, {}).expect(200)).body.status).toBe('CANCELLED');
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('ACTIVE');
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_TRANSFER_REJECTED', entity: 'member', entityId: secondGiver } })).toBe(1);

    await as(tok.owner)
      .put('/subscription-settings', { transferEnabled: false, transferBlockDebt: true, transferApprovalRequired: false, transferApprovalFirstStep: false })
      .expect(200);
    for (const role of ['RECEPTIONIST', 'BRANCH_MANAGER']) {
      await http().post(`/roles/${role}/permissions/reset`).set('Authorization', `Bearer ${tok.owner}`).set('Idempotency-Key', idem())
        .send({ reason: 'Back to the defaults' }).expect(200);
    }
  });

  // SUB-CHANGE-01: upgrade and downgrade to another package, with the credit, fee, limits and edit lock.
  it('changes a subscription to another package with the credit for the unused part, inside the settings rules', async () => {
    const quarter = (await as(tok.owner).post('/plans', { name: 'ثلاثة أشهر', durationDays: 90, price: '30000.00', access: 'HOME_BRANCH', maxFreezeDays: 14 }).expect(201)).body.id as string;
    const week = (await as(tok.owner).post('/plans', { name: 'أسبوعي', durationDays: 7, price: '3000.00', access: 'HOME_BRANCH', maxFreezeDays: 0 }).expect(201)).body.id as string;
    const member = await newMember('عضو الترقية');
    const sub = await sell(member);

    // Off until the owner turns it on; staff without subscription.change cannot ask.
    expect((await as(tok.owner).get('/subscriptions/change-rules').expect(200)).body).toMatchObject({ upgradeEnabled: false, downgradeEnabled: false, fee: '0.00' });
    await as(tok.owner).get(`/subscriptions/${sub.id}/change-quote?planId=${quarter}`).expect(409);
    await as(tok.rec).post(`/subscriptions/${sub.id}/change`, { planId: quarter }, idem()).expect(403);

    await as(tok.owner).put('/subscription-settings', { changeUpgradeEnabled: true, changeFee: '500.00', changeCreditMode: 'BAD' }).expect(400);
    await as(tok.owner).put('/subscription-settings', { changeUpgradeEnabled: true, changeFee: '500.00' }).expect(200);
    await as(tok.owner).get(`/subscriptions/${sub.id}/change-quote?planId=${sub.planId}`).expect(400);
    // Sold today: all 30 days are left, so the whole 15000 is credited.
    const quote = await as(tok.owner).get(`/subscriptions/${sub.id}/change-quote?planId=${quarter}`).expect(200);
    expect(quote.body).toMatchObject({
      direction: 'UPGRADE', listPrice: '30000.00', credit: '15000.00', newPrice: '15000.00', fee: '500.00', total: '15500.00',
      excess: '0.00', startDate: today, endDate: addDays(today, 89), remainingDays: 30, breaks: [], canOverride: true,
    });
    await as(tok.owner).get(`/subscriptions/${sub.id}/change-quote?planId=${week}`).expect(409);

    const up = await as(tok.owner).post(`/subscriptions/${sub.id}/change`, { planId: quarter, reason: 'رغبة العضو' }, idem()).expect(200);
    expect(up.body).toMatchObject({ direction: 'UPGRADE', fromSubscriptionId: sub.id, credit: '15000.00', newPrice: '15000.00', fee: '500.00', balance: '30500.00' });
    const upgraded = await prisma.subscription.findUniqueOrThrow({ where: { id: up.body.toSubscriptionId } });
    expect(upgraded).toMatchObject({ planId: quarter, changeCount: 1, status: 'ACTIVE' });
    expect(upgraded.listPrice.toFixed(2)).toBe('30000.00');
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('CANCELLED');
    expect(await prisma.outboxEvent.count({ where: { eventType: 'membership.subscription.changed', aggregateId: upgraded.id } })).toBe(1);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'membership.subscription.sold', aggregateId: upgraded.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_UPGRADED', entityId: member } })).toBe(1);

    let profile = await as(tok.owner).get(`/members/${member}`).expect(200);
    expect(profile.body).toMatchObject({ changeCount: 1, changeIndicator: false, changeHistory: null });
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === upgraded.id)).toMatchObject({ changeCount: 1, changedBy: 'UPGRADE', editLocked: false });
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === sub.id)).toMatchObject({ changedAway: 'UPGRADE', state: 'CANCELLED' });

    // One change per subscription, history from one change, edits locked, and a downgrade credit kept for the member.
    await as(tok.owner).put('/subscription-settings', {
      changeDowngradeEnabled: true, changeDowngradeExcess: 'MEMBER_BALANCE', changeMaxCount: 1, changeLockEdit: true,
      changeHistoryEnabled: true, changeHistoryThreshold: 1,
    }).expect(200);
    profile = await as(tok.owner).get(`/members/${member}`).expect(200);
    expect(profile.body).toMatchObject({ changeIndicator: true });
    expect(profile.body.changeHistory).toEqual([expect.objectContaining({ direction: 'UPGRADE', fromPlanName: 'شهري', toPlanName: 'ثلاثة أشهر', credit: '15000.00', reason: 'رغبة العضو' })]);
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === upgraded.id)).toMatchObject({ editLocked: true });
    await as(tok.owner).patch(`/subscriptions/${upgraded.id}`, { source: 'واتساب' }).expect(409);

    const down = await as(tok.owner).get(`/subscriptions/${upgraded.id}/change-quote?planId=${week}`).expect(200);
    // Paid 15000 plus the 15000 credit it carried, all 90 days left: 30000, of which 27000 is above the new price.
    expect(down.body).toMatchObject({ direction: 'DOWNGRADE', credit: '30000.00', newPrice: '0.00', excess: '27000.00', excessToBalance: true, breaks: [{ rule: 'maxCount' }] });
    await as(tok.manager).post(`/subscriptions/${upgraded.id}/change`, { planId: week }, idem()).expect(403);
    await as(tok.owner).post(`/subscriptions/${upgraded.id}/change`, { planId: week }, idem()).expect(409);
    const done = await as(tok.owner).post(`/subscriptions/${upgraded.id}/change`, { planId: week, overrideReason: 'موافقة الإدارة' }, idem()).expect(200);
    // 30500 owed, no price for the week, a 500 fee, and 27000 back to the member.
    expect(done.body).toMatchObject({ direction: 'DOWNGRADE', newPrice: '0.00', excess: '27000.00', excessToBalance: true, overriddenRules: ['maxCount'], balance: '4000.00' });
    expect(await prisma.subscriptionChange.count({ where: { memberId: member } })).toBe(2);

    // The time window counts from the payment day; a package's own days come first.
    const late = await sell(await newMember('عضو المهلة'));
    await prisma.subscription.update({ where: { id: late.id }, data: { createdAt: new Date(Date.now() - 10 * 86_400_000) } });
    await as(tok.owner).put('/subscription-settings', { changeWindowEnabled: true, changeUpgradeDays: 7 }).expect(200);
    expect((await as(tok.owner).get(`/subscriptions/${late.id}/change-quote?planId=${quarter}`).expect(200)).body.breaks).toEqual([expect.objectContaining({ rule: 'window' })]);
    await as(tok.manager).put('/subscription-settings/plan-change-days', { planIds: [ids.plan], upgradeDays: 20, downgradeDays: null }).expect(403);
    await as(tok.owner).put('/subscription-settings/plan-change-days', { planIds: [], upgradeDays: 20, downgradeDays: null }).expect(400);
    expect((await as(tok.owner).put('/subscription-settings/plan-change-days', { planIds: [ids.plan], upgradeDays: 20, downgradeDays: null }).expect(200)).body).toEqual({ updated: 1 });
    expect((await as(tok.owner).get(`/subscriptions/${late.id}/change-quote?planId=${quarter}`).expect(200)).body.breaks).toEqual([]);

    // Keeping the current end date charges the new package only for the days left.
    await as(tok.owner).put('/subscription-settings', { changeStartMode: 'KEEP_END' }).expect(200);
    const keep = await as(tok.owner).get(`/subscriptions/${late.id}/change-quote?planId=${quarter}`).expect(200);
    // 30 days of the 90-day package: 10000, less the 15000 credit, so nothing to pay and 5000 above it.
    expect(keep.body).toMatchObject({ endDate: late.endDate, listPrice: '10000.00', newPrice: '0.00', excess: '5000.00' });

    await as(tok.owner).put('/subscription-settings/plan-change-days', { planIds: [ids.plan], upgradeDays: null, downgradeDays: null }).expect(200);
    await as(tok.owner).put('/subscription-settings', {
      changeUpgradeEnabled: false, changeDowngradeEnabled: false, changeFee: '0.00', changeDowngradeExcess: 'FORFEIT', changeMaxCount: 0,
      changeLockEdit: false, changeHistoryEnabled: false, changeHistoryThreshold: 0, changeWindowEnabled: false, changeStartMode: 'TODAY_FULL',
    }).expect(200);
  });
  it('cancels by the refunds-and-cancellations settings: credit, fee, rules passed with a reason, and a refund offer', async () => {
    // The release defaults keep cancelling as it was: the whole price back, no fee, a reason required, no refund offer.
    const first = await newMember('عضو الإلغاء الأول');
    const sub = await sell(first);
    const quote = await as(tok.owner).get(`/subscriptions/${sub.id}/cancel-quote`).expect(200);
    expect(quote.body).toMatchObject({ creditMode: 'FULL', credit: '15000.00', fee: '0.00', reasonMode: 'REQUIRED', refundNow: false, breaks: [], canOverride: true });
    expect(quote.body.reasons).toContain('أخرى');
    await as(tok.rec).get(`/subscriptions/${sub.id}/cancel-quote`).expect(403);
    await as(tok.owner).post(`/subscriptions/${sub.id}/cancel`, {}).expect(400);
    const plain = await as(tok.owner).post(`/subscriptions/${sub.id}/cancel`, { reason: 'خطأ في التسجيل' }).expect(200);
    expect(plain.body).toMatchObject({ state: 'CANCELLED', credit: '15000.00', fee: '0.00', overriddenRules: [], refund: null, balance: '0.00' });
    await as(tok.owner).get(`/subscriptions/${sub.id}/cancel-quote`).expect(409);

    // The owner's rules: the unused part only, a 10% fee, a 14-day window, no cancel after a visit, a refund offer.
    await as(tok.owner).put('/subscription-settings', { cancelFeeType: 'PERCENT', cancelFeeValue: '150.00' }).expect(400);
    await as(tok.owner).put('/subscription-settings', { cancelCreditMode: 'PART' }).expect(400);
    const saved = await as(tok.owner).put('/subscription-settings', {
      cancelCreditMode: 'UNUSED', cancelFeeType: 'PERCENT', cancelFeeValue: '10.00', cancelWindowEnabled: true, cancelWindowDays: 14,
      cancelBlockAfterVisit: true, cancelRefundNow: true, cancelReasonMode: 'OPTIONAL',
    }).expect(200);
    expect(saved.body).toMatchObject({ cancelCreditMode: 'UNUSED', cancelFeeType: 'PERCENT', cancelFeeValue: '10.00', cancelWindowDays: 14, cancelRefundNow: true });

    // Started 15 days ago: 15 of 30 days are left. Paid in full by card, visited once, and paid 20 days ago.
    const second = await newMember('عضو الإلغاء الثاني');
    const half = await sell(second, addDays(today, -15));
    const paid = await as(tok.owner).post('/payments', { memberId: second, branchId: ids.b1, amount: '15000.00', method: 'CARD', subscriptionId: half.id }, idem()).expect(201);
    await entered(second, half.id);
    await prisma.subscription.update({ where: { id: half.id }, data: { createdAt: new Date(Date.now() - 20 * 86_400_000) } });

    const assessed = await as(tok.owner).get(`/subscriptions/${half.id}/cancel-quote`).expect(200);
    expect(assessed.body).toMatchObject({ creditMode: 'UNUSED', credit: '7500.00', fee: '1500.00', remainingDays: 15, reasonMode: 'OPTIONAL', refundNow: true, canOverride: true });
    expect(assessed.body.breaks.map((b: { rule: string }) => b.rule)).toEqual(['window', 'visit']);

    // The manager may cancel but not pass the rules; the owner passes them only with a written reason.
    await as(tok.manager).post(`/subscriptions/${half.id}/cancel`, { overrideReason: 'موافقة' }).expect(409);
    await as(tok.owner).post(`/subscriptions/${half.id}/cancel`, {}).expect(409);
    const cancelled = await as(tok.owner).post(`/subscriptions/${half.id}/cancel`, { overrideReason: 'موافقة المالك' }).expect(200);
    expect(cancelled.body).toMatchObject({
      state: 'CANCELLED', credit: '7500.00', fee: '1500.00', overriddenRules: ['window', 'visit'], balance: '-6000.00',
      refund: { amount: '6000.00', currency: 'SDG', payments: [{ paymentId: paid.body.id, method: 'CARD', amount: '6000.00' }] },
    });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'SUBSCRIPTION_CANCELLED', entityId: half.id } });
    expect(audit.data).toMatchObject({ creditMode: 'UNUSED', credit: '7500.00', fee: '1500.00', overrideReason: 'موافقة المالك', overridden: ['window', 'visit'] });

    // The refund goes through the payment's own refund, which keeps the cash and the ledger traceable.
    const refund = await as(tok.owner).post(`/payments/${paid.body.id}/refund`, { amount: '6000.00', reason: 'إلغاء الاشتراك' }, idem()).expect(201);
    expect(refund.body).toMatchObject({ kind: 'REFUND', amount: '6000.00', memberBalance: '0.00' });

    await as(tok.owner).put('/subscription-settings', {
      cancelCreditMode: 'FULL', cancelFeeType: 'FIXED', cancelFeeValue: '0.00', cancelWindowEnabled: false, cancelBlockAfterVisit: false,
      cancelRefundNow: false, cancelReasonMode: 'REQUIRED',
    }).expect(200);
  });

  // SUB-CANCEL-02 and APPROVALS-01: cancellations that need approval, and the approvals center that lists them.
  it('turns a cancel into a request that a first and a final approver accept, and lists it in the approvals center', async () => {
    const grant = (role: string, permission: string, granted: boolean) => http().put(`/roles/${role}/permissions`)
      .set('Authorization', `Bearer ${tok.owner}`).set('Idempotency-Key', idem())
      .send({ changes: [{ permission, granted }], reason: 'Cancel approval test' });
    await grant('RECEPTIONIST', 'subscription.cancel', true).expect(200);
    await grant('BRANCH_MANAGER', 'subscription.cancel.approve_first', true).expect(200);
    const saved = await as(tok.owner).put('/subscription-settings', { cancelApprovalRequired: true, cancelApprovalFirstStep: true }).expect(200);
    expect(saved.body).toMatchObject({ cancelApprovalRequired: true, cancelApprovalFirstStep: true });

    const member = await newMember('عضو يطلب الإلغاء');
    const sub = await sell(member);
    const quote = await as(tok.rec).get(`/subscriptions/${sub.id}/cancel-quote`).expect(200);
    expect(quote.body).toMatchObject({ credit: '15000.00', needsApproval: true });
    expect((await as(tok.owner).get(`/subscriptions/${sub.id}/cancel-quote`).expect(200)).body.needsApproval).toBe(false);

    // The desk cannot cancel directly; it sends a request, the subscription stays, and only one waits at a time.
    await as(tok.rec).post(`/subscriptions/${sub.id}/cancel`, { reason: 'سفر' }).expect(409);
    await as(tok.rec).post(`/subscriptions/${sub.id}/cancel-requests`, {}, idem()).expect(400);
    const asked = await as(tok.rec).post(`/subscriptions/${sub.id}/cancel-requests`, { reason: 'سفر' }, idem()).expect(201);
    expect(asked.body).toMatchObject({ status: 'PENDING_FIRST', subscriptionId: sub.id, estimatedCredit: '15000.00', estimatedFee: '0.00', result: null });
    await as(tok.rec).post(`/subscriptions/${sub.id}/cancel-requests`, { reason: 'سفر' }, idem()).expect(409);
    await as(tok.owner).post(`/subscriptions/${sub.id}/cancel`, { reason: 'سفر' }).expect(409);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('ACTIVE');
    const profile = await as(tok.manager).get(`/members/${member}`).expect(200);
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === sub.id).pendingCancel).toMatchObject({ id: asked.body.id, status: 'PENDING_FIRST', estimatedCredit: '15000.00' });

    // The approvals center shows the request to who may decide it, and to the requester, who may only withdraw it.
    const center = (token: string, query = 'status=PENDING&type=SUBSCRIPTION_CANCEL') => as(token).get(`/approvals?${query}`).expect(200);
    const forManager = (await center(tok.manager)).body;
    expect(forManager.items.find((i: { id: string }) => i.id === asked.body.id)).toMatchObject({ type: 'SUBSCRIPTION_CANCEL', status: 'PENDING', step: 'FIRST', subject: 'عضو يطلب الإلغاء', actions: { approve: true, reject: true, withdraw: false } });
    expect(forManager.pending.SUBSCRIPTION_CANCEL).toBeGreaterThanOrEqual(1);
    const forDesk = (await center(tok.rec)).body;
    expect(forDesk.items.find((i: { id: string }) => i.id === asked.body.id)).toMatchObject({ actions: { approve: false, reject: false, withdraw: true }, requestedBy: { id: ids.rec } });
    expect((await center(tok.owner, `status=PENDING&q=${encodeURIComponent('يطلب الإلغاء')}`)).body.items.map((i: { id: string }) => i.id)).toContain(asked.body.id);
    expect((await center(tok.owner, `status=PENDING&q=${asked.body.id.slice(0, 8)}`)).body.items.map((i: { id: string }) => i.id)).toContain(asked.body.id);
    expect((await center(tok.trainer)).body.items).toEqual([]);
    await as(tok.owner).get('/approvals?status=WAITING').expect(400);

    const step = (token: string, act: string, body: object = {}) => as(token).post(`/subscriptions/cancel-requests/${asked.body.id}/${act}`, body, idem());
    await step(tok.rec, 'approve').expect(403);
    const first = await step(tok.manager, 'approve').expect(200);
    expect(first.body).toMatchObject({ status: 'PENDING_FINAL', firstApprovedById: ids.manager });
    await step(tok.manager, 'approve').expect(403);
    const bell = await http().get('/notifications').set('Authorization', `Bearer ${tok.owner}`).expect(200);
    expect(bell.body.items.some((i: { kind: string; memberId?: string }) => i.kind === 'subscriptions.cancel_pending' && i.memberId === member)).toBe(true);
    const done = await step(tok.owner, 'approve').expect(200);
    expect(done.body).toMatchObject({ status: 'APPROVED', decidedById: ids.owner, result: { credit: '15000.00', fee: '0.00', refund: null } });
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('CANCELLED');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'SUBSCRIPTION_CANCELLED', entityId: sub.id } });
    expect(audit.data).toMatchObject({ reason: 'سفر', requestId: asked.body.id });
    await step(tok.owner, 'approve').expect(409);
    expect((await center(tok.owner, 'status=APPROVED&type=SUBSCRIPTION_CANCEL')).body.items.map((i: { id: string }) => i.id)).toContain(asked.body.id);

    // A rejection needs a reason and never comes from the requester; a withdrawal leaves the subscription as it was.
    const second = await newMember('عضو يُرفض إلغاؤه');
    const kept = await sell(second);
    const refused = await as(tok.rec).post(`/subscriptions/${kept.id}/cancel-requests`, { reason: 'ظروف' }, idem()).expect(201);
    await as(tok.owner).post(`/subscriptions/cancel-requests/${refused.body.id}/reject`, {}).expect(400);
    await as(tok.rec).post(`/subscriptions/cancel-requests/${refused.body.id}/reject`, { note: 'لا أريد' }).expect(403);
    const rejected = await as(tok.owner).post(`/subscriptions/cancel-requests/${refused.body.id}/reject`, { note: 'يكمل اشتراكه' }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'REJECTED', decisionNote: 'يكمل اشتراكه' });
    expect((await center(tok.owner, 'status=REJECTED')).body.items.map((i: { id: string }) => i.id)).toContain(refused.body.id);
    const again = await as(tok.rec).post(`/subscriptions/${kept.id}/cancel-requests`, { reason: 'ظروف' }, idem()).expect(201);
    expect((await as(tok.rec).post(`/subscriptions/cancel-requests/${again.body.id}/withdraw`, {}).expect(200)).body.status).toBe('CANCELLED');
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: kept.id } })).status).toBe('ACTIVE');
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_CANCEL_REJECTED', entity: 'member', entityId: second } })).toBe(1);

    await as(tok.owner).put('/subscription-settings', { cancelApprovalRequired: false, cancelApprovalFirstStep: false }).expect(200);
    await as(tok.owner).post(`/subscriptions/${kept.id}/cancel-requests`, { reason: 'ظروف' }, idem()).expect(409);
    for (const role of ['RECEPTIONIST', 'BRANCH_MANAGER']) {
      await http().post(`/roles/${role}/permissions/reset`).set('Authorization', `Bearer ${tok.owner}`).set('Idempotency-Key', idem())
        .send({ reason: 'Back to the defaults' }).expect(200);
    }
  });

  // SUB-RENEW-01: renewals and returning customers follow the subscription settings and stay off until turned on.
  it('marks renewals and sells a returning customer at the package returning price, by the settings', async () => {
    // A package's returning price is below its price, or it is refused.
    await as(tok.owner).post('/plans', { name: 'شهري عائد خطأ', durationDays: 30, price: '15000.00', returningPrice: '15000.00', access: 'HOME_BRANCH' }).expect(400);
    const plan = (await as(tok.owner).post('/plans', { name: 'شهري للعائدين', durationDays: 30, price: '15000.00', returningPrice: '12000.00', access: 'HOME_BRANCH' }).expect(201)).body;
    expect(plan.returningPrice).toBe('12000.00');
    await as(tok.owner).patch(`/plans/${plan.id}`, { price: '11000.00' }).expect(400);

    // The member's last subscription of this package ended 11 days ago.
    const member = await newMember('عضو عائد');
    const old = (await as(tok.owner).post('/subscriptions', { memberId: member, planId: plan.id, branchId: ids.b1, startDate: addDays(today, -30) }, idem()).expect(201)).body;
    expect(old).toMatchObject({ isRenewal: false, isReturning: false });
    await prisma.subscription.update({ where: { id: old.id }, data: { startDate: new Date(`${addDays(today, -40)}T00:00:00Z`), endDate: new Date(`${addDays(today, -11)}T00:00:00Z`) } });

    const settings = await as(tok.owner).get('/subscription-settings').expect(200);
    expect(settings.body).toMatchObject({ renewAutoTag: false, renewDashboardCard: false, returningDays: 0 });
    const quoteUrl = `/subscriptions/sale-quote?branchId=${ids.b1}&memberId=${member}&planId=${plan.id}`;
    const off = await as(tok.rec).get(quoteUrl).expect(200);
    expect(off.body).toEqual({ renewal: false, returning: false, daysSinceLastEnd: 11, returningDays: 0, listPrice: '15000.00', returningPrice: null, currency: 'SDG', instalments: null, start: expect.objectContaining({ firstVisit: false }) });
    await as(tok.recB2).get(quoteUrl).expect(403);

    await as(tok.manager).put('/subscription-settings', { renewAutoTag: true }).expect(403);
    await as(tok.owner).put('/subscription-settings', { returningDays: -1 }).expect(400);
    const saved = await as(tok.owner).put('/subscription-settings', { renewAutoTag: true, returningDays: 7 }).expect(200);
    expect(saved.body).toMatchObject({ renewAutoTag: true, returningDays: 7, renewDashboardCard: false });
    const on = await as(tok.rec).get(quoteUrl).expect(200);
    expect(on.body).toMatchObject({ renewal: true, returning: true, daysSinceLastEnd: 11, returningPrice: '12000.00' });

    // Staff without discount.apply sell at the returning price, not below it.
    await as(tok.rec).post('/subscriptions', { memberId: member, planId: plan.id, branchId: ids.b1, price: '11000.00' }, idem()).expect(403);
    const sale = (await as(tok.rec).post('/subscriptions', { memberId: member, planId: plan.id, branchId: ids.b1 }, idem()).expect(201)).body;
    expect(sale).toMatchObject({ listPrice: '15000.00', price: '12000.00', isRenewal: true, isReturning: true });
    const profile = await as(tok.rec).get(`/members/${member}`).expect(200);
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === sale.id)).toMatchObject({ isRenewal: true, isReturning: true });
    // A subscription runs now, so the member is no longer returning.
    const after = await as(tok.rec).get(quoteUrl).expect(200);
    expect(after.body).toMatchObject({ returning: false, daysSinceLastEnd: null, returningPrice: null });

    const stats = await as(tok.rec).get(`/subscriptions/stats?branchId=${ids.b1}`).expect(200);
    expect(stats.body.renewals).toBeGreaterThanOrEqual(1);
    expect(stats.body.returning).toBeGreaterThanOrEqual(1);

    // The dashboard card counts only while it is on.
    const hidden = await as(tok.rec).get(`/subscriptions/renewals-summary?branchId=${ids.b1}`).expect(200);
    expect(hidden.body).toMatchObject({ cardEnabled: false, dueCount: 0 });
    await as(tok.recB2).get(`/subscriptions/renewals-summary?branchId=${ids.b1}`).expect(403);
    await as(tok.owner).put('/subscription-settings', { renewDashboardCard: true, expiringWindowDays: 60 }).expect(200);
    const shown = await as(tok.rec).get(`/subscriptions/renewals-summary?branchId=${ids.b1}`).expect(200);
    expect(shown.body).toMatchObject({ cardEnabled: true, withinDays: 60 });
    expect(shown.body.dueCount).toBeGreaterThanOrEqual(1);

    await as(tok.owner).put('/subscription-settings', { renewAutoTag: false, renewDashboardCard: false, returningDays: 0, expiringWindowDays: 7 }).expect(200);
  });
  it('sells on instalments by the settings, settles them oldest first, and reschedules the unpaid ones', async () => {
    const put = (token: string, url: string, body: object) => http().put(url).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idem()).send(body);
    const member = await newMember('عضو بالتقسيط');
    const quoteUrl = `/subscriptions/sale-quote?branchId=${ids.b1}&memberId=${member}&planId=${ids.plan}`;
    const rows = (...parts: [number, string][]) => parts.map(([days, amount]) => ({ dueDate: addDays(today, days), amount }));
    const sellOn = (token: string, instalments: { dueDate: string; amount: string }[]) =>
      as(token).post('/subscriptions', { memberId: member, planId: ids.plan, branchId: ids.b1, instalments }, idem());

    // Off by default: no offer, and a sale on instalments is refused.
    const settings = await as(tok.owner).get('/subscription-settings').expect(200);
    expect(settings.body).toMatchObject({ instalmentsEnabled: false, instalmentMaxCount: 3, instalmentIntervalDays: 30, instalmentMinFirstType: 'FIXED', instalmentMinFirstValue: '0.00', instalmentEarlyPay: true, instalmentBell: false, instalmentRemindDays: 3, instalmentOverdueBanner: false });
    expect((await as(tok.owner).get(quoteUrl).expect(200)).body.instalments).toBeNull();
    await sellOn(tok.owner, rows([0, '5000.00'], [30, '10000.00'])).expect(400);

    await as(tok.owner).put('/subscription-settings', { instalmentMinFirstType: 'PERCENT', instalmentMinFirstValue: '150.00' }).expect(400);
    await as(tok.owner).put('/subscription-settings', { instalmentsEnabled: true, instalmentMinFirstType: 'PERCENT', instalmentMinFirstValue: '20.00' }).expect(200);
    expect((await as(tok.owner).get(quoteUrl).expect(200)).body.instalments).toEqual({ allowed: true, maxCount: 3, intervalDays: 30, minFirst: '3000.00', today });
    // Reception sells, but not on instalments until Roles grant it.
    expect((await as(tok.rec).get(quoteUrl).expect(200)).body.instalments).toMatchObject({ allowed: false });
    await sellOn(tok.rec, rows([0, '5000.00'], [30, '10000.00'])).expect(403);

    // The schedule follows the rules: first part due today and at least the minimum, at most 3 parts, adding up to the price.
    await sellOn(tok.owner, rows([0, '2000.00'], [30, '6500.00'], [60, '6500.00'])).expect(400);
    await sellOn(tok.owner, rows([0, '3000.00'], [30, '6000.00'], [60, '5000.00'])).expect(400);
    await sellOn(tok.owner, rows([0, '3000.00'], [30, '4000.00'], [60, '4000.00'], [90, '4000.00'])).expect(400);
    await sellOn(tok.owner, rows([1, '3000.00'], [30, '6000.00'], [60, '6000.00'])).expect(400);
    await sellOn(tok.owner, rows([0, '3000.00'], [60, '6000.00'], [30, '6000.00'])).expect(400);
    const sale = (await sellOn(tok.owner, rows([0, '3000.00'], [30, '6000.00'], [60, '6000.00'])).expect(201)).body;
    expect(sale.price).toBe('15000.00');
    const profile = await as(tok.owner).get(`/members/${member}`).expect(200);
    expect(profile.body.subscriptions.find((s: { id: string }) => s.id === sale.id)).toMatchObject({ instalmentCount: 3 });

    const scheduleUrl = `/subscriptions/${sale.id}/instalments`;
    const first = (await as(tok.owner).get(scheduleUrl).expect(200)).body;
    expect(first).toMatchObject({ total: '15000.00', paid: '0.00', remaining: '15000.00', dueNow: '3000.00', closed: false, earlyPay: true, canReschedule: true, today });
    expect(first.rows.map((r: { state: string }) => r.state)).toEqual(['DUE', 'UPCOMING', 'UPCOMING']);
    await as(tok.recB2).get(scheduleUrl).expect(404);
    await as(tok.owner).get(`/subscriptions/${(await sell(await newMember('بلا تقسيط'))).id}/instalments`).expect(404);

    // Payments settle the oldest instalment first.
    const pay = (amount: string) => as(tok.owner).post('/payments', { memberId: member, branchId: ids.b1, amount, method: 'CARD', subscriptionId: sale.id }, idem());
    await pay('3000.00').expect(201);
    const paidFirst = (await as(tok.owner).get(scheduleUrl).expect(200)).body;
    expect(paidFirst).toMatchObject({ paid: '3000.00', dueNow: '0.00' });
    expect(paidFirst.rows.map((r: { state: string }) => r.state)).toEqual(['PAID', 'UPCOMING', 'UPCOMING']);

    // With early payment off, a payment aimed at the subscription settles no more than what is due today.
    await as(tok.owner).put('/subscription-settings', { instalmentEarlyPay: false }).expect(200);
    expect((await pay('1000.00').expect(409)).body.message).toContain('Early payment of instalments is turned off');
    await as(tok.owner).put('/subscription-settings', { instalmentEarlyPay: true }).expect(200);
    await pay('1000.00').expect(201);
    expect((await as(tok.owner).get(scheduleUrl).expect(200)).body.rows[1]).toMatchObject({ seq: 2, paid: '1000.00', remaining: '5000.00', state: 'PARTIAL' });

    // Rescheduling replaces the unpaid instalments; the paid one stays as it is.
    await put(tok.rec, scheduleUrl, { rows: rows([10, '4000.00'], [40, '8000.00']) }).expect(403);
    await put(tok.owner, scheduleUrl, { rows: rows([10, '4000.00'], [40, '7000.00']) }).expect(400);
    await put(tok.owner, scheduleUrl, { rows: rows([-1, '4000.00'], [40, '8000.00']) }).expect(400);
    const moved = (await put(tok.owner, scheduleUrl, { rows: rows([10, '4000.00'], [40, '8000.00']), reason: 'طلب العضو' }).expect(200)).body;
    expect(moved.rows).toEqual([
      expect.objectContaining({ seq: 1, dueDate: today, amount: '3000.00', state: 'PAID' }),
      expect.objectContaining({ seq: 2, dueDate: addDays(today, 10), amount: '4000.00', paid: '1000.00', state: 'PARTIAL' }),
      expect.objectContaining({ seq: 3, dueDate: addDays(today, 40), amount: '8000.00', paid: '0.00', state: 'UPCOMING' }),
    ]);
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_INSTALMENTS_RESCHEDULED', entityId: sale.id } })).toBe(1);
    // SUB-REASONS-01: with the reschedule reason required, a reschedule without one is refused; hidden keeps none.
    await as(tok.owner).put('/subscription-settings', { rescheduleReasonMode: 'REQUIRED' }).expect(200);
    expect((await put(tok.owner, scheduleUrl, { rows: rows([12, '4000.00'], [40, '8000.00']) }).expect(400)).body.message).toContain('A reason is required');
    await put(tok.owner, scheduleUrl, { rows: rows([12, '4000.00'], [40, '8000.00']), reason: 'ظروف مالية' }).expect(200);
    await as(tok.owner).put('/subscription-settings', { rescheduleReasonMode: 'HIDDEN' }).expect(200);
    await put(tok.owner, scheduleUrl, { rows: rows([10, '4000.00'], [40, '8000.00']), reason: 'لا يُحفظ' }).expect(200);
    const hiddenAudit = await prisma.auditLog.findFirst({ where: { action: 'SUBSCRIPTION_INSTALMENTS_RESCHEDULED', entityId: sale.id }, orderBy: { createdAt: 'desc' } });
    expect(JSON.stringify(hiddenAudit?.data ?? {})).not.toContain('لا يُحفظ');
    await as(tok.owner).put('/subscription-settings', { rescheduleReasonMode: 'OPTIONAL' }).expect(200);

    // The dashboard bar and the bell count overdue instalments only while they are on.
    const summaryUrl = `/subscriptions/instalments-summary?branchId=${ids.b1}`;
    await prisma.subscriptionInstalment.update({ where: { subscriptionId_seq: { subscriptionId: sale.id, seq: 2 } }, data: { dueDate: new Date(`${addDays(today, -2)}T00:00:00Z`) } });
    expect((await as(tok.owner).get(summaryUrl).expect(200)).body).toMatchObject({ bannerEnabled: false, overdueCount: 0 });
    await as(tok.owner).put('/subscription-settings', { instalmentOverdueBanner: true, instalmentBell: true }).expect(200);
    expect((await as(tok.owner).get(summaryUrl).expect(200)).body).toMatchObject({ bannerEnabled: true, overdueCount: 1, overdueMembers: 1, overdueAmount: '3000.00' });
    expect((await as(tok.owner).get(scheduleUrl).expect(200)).body).toMatchObject({ dueNow: '3000.00' });
    const bell = await as(tok.owner).get('/notifications').expect(200);
    expect(bell.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'subscriptions.instalment_overdue', memberId: member })]));

    // A package sets its own minimum first payment, whole or not at all.
    await as(tok.owner).patch(`/plans/${ids.plan}`, { instalmentMinFirstType: 'FIXED' }).expect(400);
    const own = await as(tok.owner).patch(`/plans/${ids.plan}`, { instalmentMinFirstType: 'FIXED', instalmentMinFirstValue: '1000.00' }).expect(200);
    expect(own.body).toMatchObject({ instalmentMinFirstType: 'FIXED', instalmentMinFirstValue: '1000.00' });
    const other = await newMember('عضو آخر بالتقسيط');
    expect((await as(tok.owner).get(`/subscriptions/sale-quote?branchId=${ids.b1}&memberId=${other}&planId=${ids.plan}`).expect(200)).body.instalments).toMatchObject({ minFirst: '1000.00' });
    await as(tok.owner).patch(`/plans/${ids.plan}`, { instalmentMinFirstType: null, instalmentMinFirstValue: null }).expect(200);

    // The add-member screen: the payment now is the first instalment and the rest is split equally.
    const enrolled = await as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: { fullName: 'عضو جديد بالتقسيط', phone: nextPhone() },
      subscription: { planId: ids.plan, paymentMode: 'PARTIAL', payments: [{ method: 'CARD', amount: '5000.00' }], instalmentCount: 3 },
    }, idem()).expect(201);
    const parts = await prisma.subscriptionInstalment.findMany({ where: { subscriptionId: enrolled.body.subscription.id }, orderBy: { seq: 'asc' } });
    expect(parts.map((p) => p.amount.toFixed(2))).toEqual(['5000.00', '5000.00', '5000.00']);
    expect(parts.map((p) => p.dueDate.toISOString().slice(0, 10))).toEqual([today, addDays(today, 30), addDays(today, 60)]);

    await as(tok.owner).put('/subscription-settings', { instalmentsEnabled: false, instalmentOverdueBanner: false, instalmentBell: false, instalmentMinFirstType: 'FIXED', instalmentMinFirstValue: '0.00' }).expect(200);
  });

  it('lets a member on instalments in before they are due, then follows the late steps', async () => {
    const rows = (...parts: [number, string][]) => parts.map(([days, amount]) => ({ dueDate: addDays(today, days), amount }));
    await as(tok.owner).put('/subscription-settings', { instalmentsEnabled: true }).expect(200);
    const sellPaidFirst = async (name: string) => {
      const memberId = await newMember(name);
      const sold = (await as(tok.owner).post('/subscriptions', {
        memberId, planId: ids.plan, branchId: ids.b1, instalments: rows([0, '5000.00'], [30, '5000.00'], [60, '5000.00']),
      }, idem()).expect(201)).body;
      await as(tok.owner).post('/payments', { memberId, branchId: ids.b1, amount: '5000.00', method: 'CARD', subscriptionId: sold.id }, idem()).expect(201);
      return { memberId, saleId: sold.id as string };
    };
    // A member let in is let in again for two minutes, so each member's last scan here is the one let in.
    const door = async (memberId: string) => (await as(tok.rec).post('/check-ins', { branchId: ids.b1, memberId }).expect(201)).body;

    // The branch keeps the old rule (any debt blocks), yet the 10000 not yet due is not debt at the door.
    const onTime = await sellPaidFirst('عضو أقساط في موعدها');
    expect(await door(onTime.memberId)).toMatchObject({ result: 'ALLOWED', reason: 'OK' });

    // Another member's second instalment falls 20 days late: 17 days after the 3 grace days. The due 5000 is debt.
    const { memberId: member, saleId } = await sellPaidFirst('عضو أقساط متأخرة');
    await prisma.subscriptionInstalment.update({ where: { subscriptionId_seq: { subscriptionId: saleId, seq: 2 } }, data: { dueDate: new Date(`${addDays(today, -20)}T00:00:00Z`) } });
    expect(await door(member)).toMatchObject({ result: 'DENIED', reason: 'OUTSTANDING_BALANCE' });

    // A branch that ignores debt lets the member in, unless the entry stop's days have passed.
    await prisma.memberEntrySettings.create({ data: { branchId: ids.b1, debtMode: 'IGNORE', debtAllowance: '0' } });
    await as(tok.owner).put('/subscription-settings', { instalmentEntryStop: true, instalmentEntryStopDays: 0 }).expect(400);
    await as(tok.owner).put('/subscription-settings', { instalmentEntryStop: true, instalmentEntryStopDays: 14 }).expect(200);
    expect(await door(member)).toMatchObject({ result: 'DENIED', reason: 'INSTALMENT_OVERDUE' });
    await as(tok.owner).put('/subscription-settings', { instalmentEntryStopDays: 30 }).expect(200);
    expect(await door(member)).toMatchObject({ result: 'ALLOWED' });

    // The follow-up step opens one call follow-up per late instalment, and only while it is on.
    const sweep = app.get(InstalmentFollowUpsService);
    expect(await sweep.openDue()).toBe(0);
    await as(tok.owner).put('/subscription-settings', { instalmentFollowUp: true, instalmentFollowUpDays: 1 }).expect(200);
    expect(await sweep.openDue()).toBe(1);
    expect(await sweep.openDue()).toBe(0);
    const followUps = await prisma.memberFollowUp.findMany({ where: { memberId: member } });
    expect(followUps).toEqual([expect.objectContaining({ channel: 'CALL', status: 'OPEN', branchId: ids.b1, createdById: ids.owner })]);
    expect(followUps[0]!.instalmentId).not.toBeNull();
    expect(followUps[0]!.note).toContain('متأخر 20 يوماً');

    const settings = (await as(tok.owner).get('/subscription-settings').expect(200)).body;
    expect(settings).toMatchObject({ instalmentGraceDays: 3, instalmentFollowUp: true, instalmentFollowUpDays: 1, instalmentBookingBlock: false, instalmentBookingBlockDays: 7, instalmentEntryStop: true, instalmentEntryStopDays: 30 });

    await prisma.memberEntrySettings.delete({ where: { branchId: ids.b1 } });
    await as(tok.owner).put('/subscription-settings', { instalmentsEnabled: false, instalmentFollowUp: false, instalmentEntryStop: false, instalmentEntryStopDays: 14 }).expect(200);
  });

  // SUB-START-01: Subscription settings → 8. Start and first attendance.
  it('limits the start day, waits for the first attendance from the planned start, and follows up a no-show', async () => {
    const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
    const dbDay = (value: string) => new Date(`${value}T00:00:00Z`);
    const sellAs = (token: string, memberId: string, extra: object = {}) =>
      as(token).post('/subscriptions', { memberId, planId: ids.plan, branchId: ids.b1, ...extra }, idem());
    const quoteFor = async (memberId: string) =>
      (await as(tok.rec).get(`/subscriptions/sale-quote?branchId=${ids.b1}&memberId=${memberId}&planId=${ids.plan}`).expect(200)).body;

    // Off by default: no limit ahead, 31 days back, no package starting on the first attendance, 7 waiting days.
    expect((await as(tok.owner).get('/subscription-settings').expect(200)).body).toMatchObject({
      startFutureMaxDays: null, startPastMaxDays: 31, firstVisitStart: false, firstVisitWaitDays: 7, firstVisitLapse: 'KEEP_ORIGINAL',
      noShowFollowUp: false, noShowDays: 3,
    });
    const first = await newMember('عضو يبدأ من أول حضور');
    expect((await quoteFor(first)).start).toMatchObject({ firstVisit: false, firstVisitDefault: false, waitDays: 7, lapse: 'KEEP_ORIGINAL' });
    // A start in the past cannot wait for the first attendance.
    await sellAs(tok.owner, first, { startOnFirstVisit: true, startDate: addDays(today, -1) }).expect(400);

    // The limits hold for the desk; the owner holds subscription.start.override and sells past them.
    await as(tok.owner).put('/subscription-settings', { startFutureMaxDays: 7, startPastMaxDays: 2, firstVisitStart: true, firstVisitWaitDays: 10 }).expect(200);
    const limited = await newMember('عضو حدود البداية');
    await sellAs(tok.rec, limited, { startDate: addDays(today, 8) }).expect(400);
    await sellAs(tok.rec, limited, { startDate: addDays(today, -3) }).expect(400);
    // A planned start ahead waits from that day until the last allowed day; the end allows for the whole wait.
    const planned = (await sellAs(tok.owner, limited, { startDate: addDays(today, 8) }).expect(201)).body;
    expect(planned).toMatchObject({
      awaitingFirstVisit: true, plannedStartDate: addDays(today, 8), firstVisitBy: addDays(today, 18), firstVisitLapse: 'KEEP_ORIGINAL',
      startDate: addDays(today, 8), endDate: addDays(today, 47),
    });

    // A package can turn the policy off for itself, and the seller can still choose at sale.
    await as(tok.owner).patch(`/plans/${ids.plan}`, { firstVisitPolicy: 'OFF' }).expect(200);
    expect((await quoteFor(first)).start).toMatchObject({ firstVisit: true, firstVisitDefault: false });
    const optOut = await newMember('عضو يبدأ فوراً');
    expect((await sellAs(tok.rec, optOut, {}).expect(201)).body).toMatchObject({ awaitingFirstVisit: false, plannedStartDate: null, startDate: today });
    await as(tok.owner).patch(`/plans/${ids.plan}`, { firstVisitPolicy: 'INHERIT' }).expect(200);

    // The package follows the settings now; the sale waits and cannot be frozen.
    const quote = await quoteFor(first);
    expect(quote.start).toMatchObject({ firstVisit: true, firstVisitDefault: true, waitDays: 10, lapse: 'KEEP_ORIGINAL', futureMaxDays: 7, pastMaxDays: 2, overrideAllowed: false, today });
    const waiting = (await sellAs(tok.rec, first).expect(201)).body;
    expect(waiting).toMatchObject({ awaitingFirstVisit: true, plannedStartDate: today, firstVisitBy: addDays(today, 10), startDate: today, endDate: addDays(today, 39) });
    await as(tok.owner).post(`/subscriptions/${waiting.id}/freeze`, {}).expect(409);
    const profile = (await as(tok.rec).get(`/members/${first}`).expect(200)).body;
    expect(profile.subscriptions.find((s: { id: string }) => s.id === waiting.id)).toMatchObject({ awaitingFirstVisit: true, plannedStartDate: today, firstVisitBy: addDays(today, 10) });

    // The first entry starts it today and its 30 days run from there.
    await as(tok.owner).post('/payments', { memberId: first, branchId: ids.b1, amount: '15000.00', method: 'CARD', subscriptionId: waiting.id }, idem()).expect(201);
    expect((await as(tok.rec).post('/check-ins', { branchId: ids.b1, memberId: first }).expect(201)).body).toMatchObject({ result: 'ALLOWED', reason: 'OK' });
    const started = await prisma.subscription.findUniqueOrThrow({ where: { id: waiting.id } });
    expect({ awaiting: started.awaitingFirstVisit, by: started.firstVisitBy, start: day(started.startDate), end: day(started.endDate) })
      .toEqual({ awaiting: false, by: null, start: today, end: addDays(today, 29) });
    expect(started.firstVisitAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_FIRST_VISIT_STARTED', entityId: waiting.id } })).toBe(1);

    // A member who never comes keeps the original dates; the last allowed day itself still counts.
    const absent = await newMember('عضو لم يحضر');
    const never = (await sellAs(tok.owner, absent).expect(201)).body;
    const sweep = app.get(SubscriptionStartService);
    await prisma.subscription.update({ where: { id: never.id }, data: { plannedStartDate: dbDay(addDays(today, -6)), firstVisitBy: dbDay(today) } });
    expect((await sweep.sweep()).started).toBe(0);
    await prisma.subscription.update({ where: { id: never.id }, data: { firstVisitBy: dbDay(addDays(today, -1)) } });
    expect((await sweep.sweep()).started).toBe(1);
    const kept = await prisma.subscription.findUniqueOrThrow({ where: { id: never.id } });
    expect({ awaiting: kept.awaitingFirstVisit, start: day(kept.startDate), end: day(kept.endDate) })
      .toEqual({ awaiting: false, start: addDays(today, -6), end: addDays(today, 23) });
    expect(await prisma.auditLog.count({ where: { action: 'SUBSCRIPTION_AUTO_STARTED', entityId: never.id } })).toBe(1);

    // A sale made under "start on the last allowed day" keeps that policy after the settings change back.
    await as(tok.owner).put('/subscription-settings', { firstVisitLapse: 'START_LAST_DAY' }).expect(200);
    const late = await newMember('عضو بدأ من آخر يوم');
    const lastDay = (await sellAs(tok.owner, late).expect(201)).body;
    expect(lastDay.firstVisitLapse).toBe('START_LAST_DAY');
    await as(tok.owner).put('/subscription-settings', { firstVisitLapse: 'KEEP_ORIGINAL' }).expect(200);
    await prisma.subscription.update({ where: { id: lastDay.id }, data: { plannedStartDate: dbDay(addDays(today, -8)), firstVisitBy: dbDay(addDays(today, -4)) } });
    expect((await sweep.sweep()).started).toBe(1);
    const moved = await prisma.subscription.findUniqueOrThrow({ where: { id: lastDay.id } });
    expect({ start: day(moved.startDate), end: day(moved.endDate) }).toEqual({ start: addDays(today, -4), end: addDays(today, 25) });

    // The no-show step opens one call follow-up for the seller, only while it is on, and only once.
    await sweep.sweep();
    expect(await prisma.memberFollowUp.count({ where: { memberId: absent } })).toBe(0);
    await as(tok.owner).put('/subscription-settings', { noShowFollowUp: true, noShowDays: 3 }).expect(200);
    await sweep.sweep();
    expect(await sweep.sweep()).toMatchObject({ followUps: 0 });
    const followUps = await prisma.memberFollowUp.findMany({ where: { memberId: absent } });
    expect(followUps).toEqual([expect.objectContaining({ channel: 'CALL', status: 'OPEN', branchId: ids.b1, assignedToId: ids.owner, createdById: ids.owner })]);
    expect(followUps[0]!.note).toContain('منذ 6 يوماً');
    expect(await prisma.memberFollowUp.count({ where: { memberId: late } })).toBe(1);
    expect(await prisma.memberFollowUp.count({ where: { memberId: first } })).toBe(0);

    await as(tok.owner).put('/subscription-settings', { startFutureMaxDays: null, startPastMaxDays: 31, firstVisitStart: false, firstVisitWaitDays: 7, noShowFollowUp: false }).expect(200);
  });

  it('lets subscriptions of different package types run together when the package policy says so', async () => {
    expect((await as(tok.owner).get('/subscription-settings').expect(200)).body).toMatchObject({ planTypesFirst: true, overlapByType: false });
    const gymType = (await as(tok.owner).post('/plan-types', { name: 'جيم سياسة الباقات' }).expect(201)).body.id as string;
    const ptType = (await as(tok.owner).post('/plan-types', { name: 'تدريب سياسة الباقات' }).expect(201)).body.id as string;
    const gym = (await as(tok.owner).post('/plans', { name: 'جيم شهري للسياسة', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: gymType }).expect(201)).body.id as string;
    const pt = (await as(tok.owner).post('/plans', { name: 'تدريب شهري للسياسة', durationDays: 30, price: '20000.00', access: 'HOME_BRANCH', typeId: ptType }).expect(201)).body.id as string;
    const sell = (memberId: string, planId: string, extra: object = {}) =>
      as(tok.owner).post('/subscriptions', { memberId, planId, branchId: ids.b1, ...extra }, idem());

    // Off, as before: no two subscriptions of a member overlap, whatever their packages.
    const member = await newMember('عضو جيم وتدريب');
    expect((await sell(member, gym).expect(201)).body).toMatchObject({ startDate: today, endDate: addDays(today, 29) });
    await sell(member, pt, { startDate: today }).expect(409);

    // On: personal training runs beside the gym subscription; the same type still never overlaps.
    await as(tok.owner).put('/subscription-settings', { overlapByType: true }).expect(200);
    expect((await sell(member, pt, { startDate: today }).expect(201)).body).toMatchObject({ startDate: today, endDate: addDays(today, 29) });
    await sell(member, gym, { startDate: addDays(today, 5) }).expect(409);
    // A sale with no start day queues after the current subscription of its own type only.
    expect((await sell(member, gym).expect(201)).body).toMatchObject({ startDate: addDays(today, 30), endDate: addDays(today, 59) });
    expect((await sell(member, pt).expect(201)).body).toMatchObject({ startDate: addDays(today, 30) });

    await as(tok.owner).put('/subscription-settings', { overlapByType: false }).expect(200);
  });

  // SUB-REASONS-01: Subscription settings → 10. Reasons for financial changes.
  it('offers the ready-made financial reasons and asks for a discount reason when the settings say so', async () => {
    const settings = (await as(tok.owner).get('/subscription-settings').expect(200)).body;
    expect(settings).toMatchObject({ discountReasonMode: 'HIDDEN', rescheduleReasonMode: 'OPTIONAL' });
    expect(Array.isArray(settings.refundReasons)).toBe(true);
    // Any signed-in staff member reads the lists (the reception's forms offer them); the settings stay with the owner.
    const lists = (await as(tok.rec).get('/financial-reasons').expect(200)).body;
    expect(Object.keys(lists).sort()).toEqual(['creditNoteReasons', 'discountReasonMode', 'discountReasons', 'refundReasons', 'rescheduleReasonMode', 'rescheduleReasons', 'saleCancelReasons', 'sellerChangeReasons']);
    await as(tok.rec).put('/subscription-settings', { refundReasons: ['تجربة'] }).expect(403);
    await http().get('/financial-reasons').expect(401);

    // The lists are cleaned: spaces trimmed, repeats dropped; more than 20 or longer than 60 letters is refused.
    const saved = (await as(tok.owner).put('/subscription-settings', { sellerChangeReasons: [' خطأ في التسجيل ', 'خطأ في التسجيل', 'نقل العميل'] }).expect(200)).body;
    expect(saved.sellerChangeReasons).toEqual(['خطأ في التسجيل', 'نقل العميل']);
    await as(tok.owner).put('/subscription-settings', { refundReasons: Array.from({ length: 21 }, (_, i) => `سبب ${i}`) }).expect(400);
    await as(tok.owner).put('/subscription-settings', { refundReasons: ['س'.repeat(61)] }).expect(400);
    await as(tok.owner).put('/subscription-settings', { discountReasonMode: 'ALWAYS' }).expect(400);

    const sell = (memberId: string, extra: object = {}) =>
      as(tok.owner).post('/subscriptions', { memberId, planId: ids.plan, branchId: ids.b1, ...extra }, idem());
    // Hidden, as before: a discount needs no reason and keeps none.
    const before = (await sell(await newMember('خصم بلا سبب'), { price: '10000.00', discountReason: 'لا يُحفظ' }).expect(201)).body;
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: before.id } })).discountReason).toBeNull();

    // Required: a discount without a reason is refused; the reason is kept with the subscription and its audit entry.
    await as(tok.owner).put('/subscription-settings', { discountReasonMode: 'REQUIRED' }).expect(200);
    const member = await newMember('خصم بسبب');
    expect((await sell(member, { price: '10000.00' }).expect(400)).body.message).toContain('A reason is required for the discount');
    const sale = (await sell(member, { price: '10000.00', discountReason: ' عرض ترويجي ' }).expect(201)).body;
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sale.id } })).discountReason).toBe('عرض ترويجي');
    const audit = await prisma.auditLog.findFirst({ where: { action: 'SUBSCRIPTION_SOLD', entityId: sale.id } });
    expect(JSON.stringify(audit?.data ?? {})).toContain('عرض ترويجي');
    // A sale at the full price asks for nothing.
    await sell(await newMember('بلا خصم')).expect(201);
    // The add-member screen passes the reason on.
    await as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: { fullName: 'عضو جديد بخصم', phone: nextPhone() },
      subscription: { planId: ids.plan, paymentMode: 'FULL', discountAmount: '1000.00', payments: [{ method: 'CASH', amount: '14000.00' }] },
    }, idem()).expect(400);
    const enrolled = await as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: { fullName: 'عضو جديد بخصم وسبب', phone: nextPhone() },
      subscription: { planId: ids.plan, paymentMode: 'FULL', discountAmount: '1000.00', discountReason: 'عضو قديم', payments: [{ method: 'CASH', amount: '14000.00' }] },
    }, idem()).expect(201);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: enrolled.body.subscription.id } })).discountReason).toBe('عضو قديم');

    await as(tok.owner).put('/subscription-settings', { discountReasonMode: 'HIDDEN' }).expect(200);
  });
});
