import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { EnrollmentService } from '../src/enrollment/enrollment.service';
import { MemberPointsExpiryService } from '../src/members/points-expiry.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, idem, resetDatabase, staffWithToken } from './helpers';

// MEM-ADD-001: the two-step add-member flow, its rules, drafts and settings.
describe('add member and subscription (e2e)', () => {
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
    del: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });

  let phoneSeq = 100;
  const nextPhone = () => `+2499500${String(phoneSeq++).padStart(5, '0')}`;
  const member = (extra: object = {}) => ({ fullName: 'عضو جديد', phone: nextPhone(), gender: 'MALE', birthDate: '1995-04-10', ...extra });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249950000001', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.b1 = (await as(tok.owner).post('/branches', { code: 'ENR1', name: 'فرع التسجيل' }).expect(201)).body.id;
    ids.b2 = (await as(tok.owner).post('/branches', { code: 'ENR2', name: 'فرع آخر' }).expect(201)).body.id;
    const rec = await staffWithToken(app, prisma, '+249950000002', [{ role: 'RECEPTIONIST', branchId: ids.b1 }]);
    tok.rec = rec.token;
    ids.rec = rec.userId;
    tok.manager = (await staffWithToken(app, prisma, '+249950000003', [{ role: 'BRANCH_MANAGER', branchId: ids.b1 }])).token;
    tok.trainerUser = (await staffWithToken(app, prisma, '+249950000004', [{ role: 'TRAINER', branchId: ids.b1 }])).token;
    ids.trainer = (await prisma.user.findUniqueOrThrow({ where: { phone: '+249950000004' } })).id;
    ids.otherBranchStaff = (await staffWithToken(app, prisma, '+249950000005', [{ role: 'RECEPTIONIST', branchId: ids.b2 }])).userId;
    ids.gymType = (await as(tok.owner).post('/plan-types', { name: 'GYM' }).expect(201)).body.id;
    ids.ptType = (await as(tok.owner).post('/plan-types', { name: 'PT' }).expect(201)).body.id;
    ids.gym = (await as(tok.owner).post('/plans', { name: 'جيم شهري', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, maxDiscountPercent: '20' }).expect(201)).body.id;
    ids.pt = (await as(tok.owner).post('/plans', { name: 'تدريب شخصي', durationDays: 30, price: '40000.00', access: 'HOME_BRANCH', typeId: ids.ptType }).expect(201)).body.id;
    await as(tok.rec).post('/cash-sessions/open', { branchId: ids.b1, openingFloat: '0.00' }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('offers package types with counts, plans with prices, sellers and the suggested trainer', async () => {
    const res = await as(tok.rec).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(res.body.settings).toMatchObject({ subscriptionOptional: true, requireIdentity: false, ptRequiresGymMembership: false, ptMinAge: 16 });
    expect(res.body.settings.sources.length).toBeGreaterThan(0);
    expect(res.body.packageTypes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: ids.gymType, planCount: 1 }),
      expect.objectContaining({ id: ids.ptType, planCount: 1 }),
    ]));
    expect(res.body.plans.find((p: { id: string }) => p.id === ids.gym)).toMatchObject({ price: '15000.00', maxDiscountPercent: '20.00' });
    expect(res.body.capabilities).toMatchObject({ canSell: true, canDiscount: false, unlimitedDiscount: false, canOverride: false, canCollect: true });
    expect(res.body.cashSessionOpen).toBe(true);
    expect(res.body.trainers).toEqual([{ id: ids.trainer, name: expect.any(String), activeMembers: 0, capacity: 40 }]);
    expect(res.body.suggestedTrainerId).toBe(ids.trainer);
    const sellerIds = res.body.sellers.map((s: { id: string }) => s.id);
    expect(sellerIds).toEqual(expect.arrayContaining([ids.owner, ids.rec, ids.trainer]));
    expect(sellerIds).not.toContain(ids.otherBranchStaff);
    await as(tok.rec).get(`/enrollments/options?branchId=${ids.b2}`).expect(403);
    await as(tok.trainerUser).get(`/enrollments/options?branchId=${ids.b1}`).expect(403);
  });

  it('quotes the price on the server and keeps percent and amount in step', async () => {
    const byPercent = await as(tok.owner).post('/enrollments/quote', { branchId: ids.b1, planId: ids.gym, discountPercent: '10', startDate: '2026-12-20' }).expect(200);
    expect(byPercent.body).toMatchObject({ listPrice: '15000.00', discountAmount: '1500.00', finalPrice: '13500.00', startDate: '2026-12-20', endDate: '2027-01-18', discountAllowed: true, discountAboveCap: false });
    const byAmount = await as(tok.owner).post('/enrollments/quote', { branchId: ids.b1, planId: ids.gym, discountAmount: '1000.00' }).expect(200);
    expect(byAmount.body).toMatchObject({ discountPercent: '6.67', finalPrice: '14000.00' });
    const noRight = await as(tok.rec).post('/enrollments/quote', { branchId: ids.b1, planId: ids.gym, discountPercent: '5' }).expect(200);
    expect(noRight.body.discountAllowed).toBe(false);
    const aboveCap = await as(tok.manager).post('/enrollments/quote', { branchId: ids.b1, planId: ids.gym, discountPercent: '25' }).expect(200);
    expect(aboveCap.body).toMatchObject({ discountAboveCap: true, discountAllowed: false });
    await as(tok.owner).post('/enrollments/quote', { branchId: ids.b1, planId: ids.gym, discountAmount: '20000.00' }).expect(400);
    await as(tok.owner).post('/enrollments/quote', { branchId: ids.b1, planId: ids.gym, discountAmount: '1.00', discountPercent: '1' }).expect(400);
  });

  it('saves the member, the subscription and a split payment in one step, with the usual events', async () => {
    const key = idem();
    const body = {
      branchId: ids.b1,
      member: member({ identityType: 'NATIONAL_ID', identityNumber: '12 345-678' }),
      subscription: {
        planId: ids.gym, trainerId: ids.trainer, source: 'إنستغرام', paymentMode: 'FULL',
        payments: [{ method: 'CASH', amount: '10000.00' }, { method: 'MOBILE_WALLET', amount: '5000.00', reference: 'BNK-1' }],
      },
    };
    const res = await as(tok.rec).post('/enrollments', body, key).expect(201);
    expect(res.body.member.memberNo).toEqual(expect.any(Number));
    expect(res.body.subscription).toMatchObject({ price: '15000.00', sellerId: ids.rec, trainerId: ids.trainer, source: 'إنستغرام' });
    expect(res.body.payments).toHaveLength(2);
    expect(res.body).toMatchObject({ balance: '0.00', balanceCurrency: 'SDG', overridden: [] });
    const memberId = res.body.member.id;
    const saved = await prisma.member.findUniqueOrThrow({ where: { id: memberId } });
    expect({ type: saved.identityType, number: saved.identityNumber }).toEqual({ type: 'NATIONAL_ID', number: '12345678' });
    const events = await prisma.outboxEvent.findMany({ where: { OR: [{ aggregateId: memberId }, { payload: { path: ['memberId'], equals: memberId } }] } });
    const types = events.map((e) => e.eventType);
    expect(types).toEqual(expect.arrayContaining(['member.created', 'membership.subscription.sold', 'finance.payment.collected']));
    expect(types.filter((t) => t === 'finance.payment.collected')).toHaveLength(2);
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { memberId } });
    const allocated = await prisma.paymentAllocation.aggregate({ where: { invoiceId: invoice.id, reversedAt: null }, _sum: { amount: true } });
    expect(allocated._sum.amount?.toFixed(2)).toBe('15000.00');
    expect(await prisma.auditLog.count({ where: { action: 'MEMBER_ENROLLED', entityId: memberId } })).toBe(1);

    // A repeat of the same request (double tap, lost network) returns the same result and writes nothing new.
    const again = await as(tok.rec).post('/enrollments', body, key).expect(201);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(again.body.member.id).toBe(memberId);
    expect(await prisma.member.count({ where: { phone: body.member.phone } })).toBe(1);
    expect(await prisma.payment.count({ where: { memberId } })).toBe(2);

    // The same identity document cannot be registered twice.
    const dup = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member({ identityType: 'NATIONAL_ID', identityNumber: '12345678' }) }, idem()).expect(409);
    expect(dup.body.message).toContain('identity document');

    // The trainer now has one active member, so the next suggestion counts it.
    const options = await as(tok.rec).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(options.body.trainers[0]).toMatchObject({ id: ids.trainer, activeMembers: 1 });
  });

  it('checks the payment against the server price and leaves the rest owed for a partial payment', async () => {
    await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member(),
      subscription: { planId: ids.gym, paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '14000.00' }] },
    }, idem()).expect(400);
    await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member(),
      subscription: { planId: ids.gym, paymentMode: 'PARTIAL', payments: [{ method: 'CASH', amount: '15000.00' }] },
    }, idem()).expect(400);
    const partial = await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member(),
      subscription: { planId: ids.gym, paymentMode: 'PARTIAL', payments: [{ method: 'CARD', amount: '5000.00' }] },
    }, idem()).expect(201);
    expect(partial.body).toMatchObject({ balance: '10000.00' });
    // Nothing was saved by the refused attempts above.
    expect(await prisma.auditLog.count({ where: { action: 'MEMBER_ENROLLED' } })).toBe(2);
  });

  it('enforces discount rights and the plan cap on the server', async () => {
    const discounted = (percent: string) => ({
      branchId: ids.b1, member: member(),
      subscription: { planId: ids.gym, discountPercent: percent, paymentMode: 'PARTIAL', payments: [] },
    });
    await as(tok.rec).post('/enrollments', discounted('5'), idem()).expect(403);
    const within = await as(tok.manager).post('/enrollments', discounted('20'), idem()).expect(201);
    expect(within.body.subscription.price).toBe('12000.00');
    await as(tok.manager).post('/enrollments', discounted('25'), idem()).expect(403);
    // The same cap applies to a sale outside the flow.
    const memberId = within.body.member.id;
    await as(tok.manager).post('/subscriptions', { memberId, planId: ids.gym, branchId: ids.b1, price: '11000.00' }, idem()).expect(403);
    // discount.unlimited (owner by default) goes past it, and the audit records it.
    const owner = await as(tok.owner).post('/enrollments', discounted('25'), idem()).expect(201);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'SUBSCRIPTION_SOLD', entityId: owner.body.subscription.id } });
    expect(audit.data).toMatchObject({ discountAboveCap: true });
  });

  it('applies the settings rules, with an override only for its holder and only with a reason', async () => {
    await as(tok.rec).get('/subscription-settings').expect(403);
    await as(tok.owner).put('/subscription-settings', { ptPlanTypeIds: ['00000000-0000-4000-8000-000000000000'] }).expect(400);
    const set = await as(tok.owner).put('/subscription-settings', {
      requireIdentity: true, requireGuardianForMinors: true, ptRequiresGymMembership: true, ptPlanTypeIds: [ids.ptType], sources: ['إنستغرام', ' إنستغرام ', 'جوجل'],
    }).expect(200);
    expect(set.body).toMatchObject({ requireIdentity: true, ptPlanTypeIds: [ids.ptType], sources: ['إنستغرام', 'جوجل'] });

    // No identity: the receptionist cannot override.
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member(), overrideReason: 'ينسى البطاقة' }, idem()).expect(403);
    // The owner can, but only with a reason.
    await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: member() }, idem()).expect(400);
    const overridden = await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: member(), overrideReason: 'سيحضر البطاقة غدا' }, idem()).expect(201);
    expect(overridden.body.overridden).toEqual(['IDENTITY_REQUIRED']);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_ENROLLED', entityId: overridden.body.member.id } });
    expect(audit.data).toMatchObject({ overridden: ['IDENTITY_REQUIRED'], overrideReason: 'سيحضر البطاقة غدا' });

    // A minor needs a guardian, and nobody can override that.
    const minor = member({ birthDate: '2014-01-01', identityType: 'OTHER', identityNumber: 'SCH-0001' });
    await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: minor, overrideReason: 'test' }, idem()).expect(400);
    // Leaving the birth date empty does not skip the guardian rule.
    const noBirthDate = { ...member({ identityType: 'OTHER', identityNumber: 'NB-0001' }), birthDate: undefined };
    const skipped = await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: noBirthDate, overrideReason: 'test' }, idem()).expect(400);
    expect(JSON.stringify(skipped.body)).toContain('Enter the birth date');
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: { ...minor, guardianName: 'ولي الأمر', guardianPhone: '+249950099999', guardianRelation: 'الأب' } }, idem()).expect(201);

    // Personal training for a new member needs a gym subscription: only an override passes it.
    const ptBody = (extra: object = {}) => ({
      branchId: ids.b1, member: member({ identityType: 'PASSPORT', identityNumber: `P${phoneSeq}` }),
      subscription: { planId: ids.pt, paymentMode: 'PARTIAL', payments: [] }, ...extra,
    });
    const refused = await as(tok.rec).post('/enrollments', ptBody(), idem()).expect(403);
    expect(refused.body.message).toContain('gym subscription');
    const pt = await as(tok.owner).post('/enrollments', ptBody({ overrideReason: 'باقة تدريب فقط بموافقة الإدارة' }), idem()).expect(201);
    expect(pt.body.overridden).toEqual(['PT_GYM_MEMBERSHIP_REQUIRED']);

    // The same rules on quick registration and on a sale from the member's profile.
    const quick = (extra: object = {}) => ({ fullName: 'تسجيل سريع', phone: nextPhone(), homeBranchId: ids.b1, birthDate: '1990-01-01', ...extra });
    await as(tok.rec).post('/members', quick()).expect(403);
    await as(tok.owner).post('/members', quick()).expect(400);
    const quickNoBirth = await as(tok.rec).post('/members', quick({ birthDate: undefined, identityType: 'OTHER', identityNumber: 'Q-0001' })).expect(400);
    expect(JSON.stringify(quickNoBirth.body)).toContain('Enter the birth date');
    const quickOk = await as(tok.rec).post('/members', quick({ identityType: 'OTHER', identityNumber: 'Q-0002' })).expect(201);
    const quickOverride = await as(tok.owner).post('/members', quick({ overrideReason: 'سيحضر البطاقة' })).expect(201);
    const quickAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_CREATED', entityId: quickOverride.body.id } });
    expect(quickAudit.data).toMatchObject({ overridden: ['IDENTITY_REQUIRED'], overrideReason: 'سيحضر البطاقة' });
    // A sale checks the member as stored: this one has no identity on file.
    await as(tok.rec).post('/subscriptions', { memberId: quickOverride.body.id, planId: ids.gym, branchId: ids.b1 }, idem()).expect(403);
    await as(tok.owner).post('/subscriptions', { memberId: quickOverride.body.id, planId: ids.gym, branchId: ids.b1 }, idem()).expect(400);
    const soldOverride = await as(tok.owner).post('/subscriptions', { memberId: quickOverride.body.id, planId: ids.gym, branchId: ids.b1, overrideReason: 'سيحضر البطاقة' }, idem()).expect(201);
    const saleAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'SUBSCRIPTION_SOLD', entityId: soldOverride.body.id } });
    expect(saleAudit.data).toMatchObject({ overridden: ['IDENTITY_REQUIRED'], overrideReason: 'سيحضر البطاقة' });
    await as(tok.rec).post('/subscriptions', { memberId: quickOk.body.id, planId: ids.gym, branchId: ids.b1 }, idem()).expect(201);

    // A subscription may become required.
    await as(tok.owner).put('/subscription-settings', { subscriptionOptional: false, requireIdentity: false, requireGuardianForMinors: false, ptRequiresGymMembership: false }).expect(200);
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member() }, idem()).expect(400);
    await as(tok.owner).put('/subscription-settings', { subscriptionOptional: true }).expect(200);
  });

  it('checks the seller and the trainer belong to the branch', async () => {
    const body = (extra: object) => ({ branchId: ids.b1, member: member(), subscription: { planId: ids.gym, paymentMode: 'PARTIAL', payments: [], ...extra } });
    await as(tok.rec).post('/enrollments', body({ sellerId: ids.otherBranchStaff }), idem()).expect(400);
    await as(tok.rec).post('/enrollments', body({ trainerId: ids.rec }), idem()).expect(400);
    const ok = await as(tok.rec).post('/enrollments', body({ sellerId: ids.owner }), idem()).expect(201);
    expect(ok.body.subscription.sellerId).toBe(ids.owner);
  });

  it('keeps drafts per branch and per staff member, and deletes the draft when the member is saved', async () => {
    const draft = await as(tok.rec).post('/enrollments/drafts', { branchId: ids.b1, title: 'سارة', data: { step: 1, member: { fullName: 'سارة' } } }).expect(201);
    expect(draft.body).toMatchObject({ title: 'سارة', data: { step: 1 } });
    const updated = await as(tok.rec).put(`/enrollments/drafts/${draft.body.id}`, { title: 'سارة أحمد', data: { step: 2 } }).expect(200);
    expect(updated.body).toMatchObject({ title: 'سارة أحمد', data: { step: 2 } });
    const list = await as(tok.rec).get(`/enrollments/drafts?branchId=${ids.b1}`).expect(200);
    expect(list.body.map((d: { id: string }) => d.id)).toContain(draft.body.id);
    expect(list.body[0]).not.toHaveProperty('data');
    // Another staff member of the same branch neither lists nor opens it.
    const others = await as(tok.manager).get(`/enrollments/drafts?branchId=${ids.b1}`).expect(200);
    expect(others.body.map((d: { id: string }) => d.id)).not.toContain(draft.body.id);
    await as(tok.manager).get(`/enrollments/drafts/${draft.body.id}`).expect(404);
    await as(tok.manager).put(`/enrollments/drafts/${draft.body.id}`, { title: 'x', data: {} }).expect(404);
    await as(tok.rec).get(`/enrollments/drafts?branchId=${ids.b2}`).expect(403);
    await as(tok.rec).post('/enrollments/drafts', { branchId: ids.b1, title: 'كبير', data: { blob: 'x'.repeat(70_000) } }).expect(400);

    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member(), draftId: draft.body.id }, idem()).expect(201);
    await as(tok.rec).get(`/enrollments/drafts/${draft.body.id}`).expect(404);

    const other = await as(tok.rec).post('/enrollments/drafts', { branchId: ids.b1, title: 'مؤقت', data: {} }).expect(201);
    await as(tok.rec).del(`/enrollments/drafts/${other.body.id}`).expect(204);
    await prisma.memberEnrollmentDraft.create({ data: { branchId: ids.b1, createdById: ids.rec, title: 'قديم', data: {}, expiresAt: new Date(Date.now() - 1000) } });
    const after = await as(tok.rec).get(`/enrollments/drafts?branchId=${ids.b1}`).expect(200);
    expect(after.body.map((d: { title: string }) => d.title)).not.toContain('قديم');
    // The scheduled sweep deletes it from the database, not only from the list.
    expect(await app.get(EnrollmentService).purgeExpiredDrafts()).toBeGreaterThanOrEqual(1);
    expect(await prisma.memberEnrollmentDraft.count({ where: { title: 'قديم' } })).toBe(0);
  });

  it('records identity and guardian on the member profile and lets them be edited', async () => {
    const res = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member({ guardianName: 'الأم', guardianPhone: '+249950088888' }) }, idem()).expect(201);
    const id = res.body.member.id;
    const detail = await as(tok.rec).get(`/members/${id}`).expect(200);
    expect(detail.body).toMatchObject({ guardianName: 'الأم', guardianPhone: '+249950088888', identityType: null, identityNumber: null, identityOnFile: false, contactsHidden: false });
    // A trainer reads the profile but not the guardian or emergency contact (no member.contact.read).
    const asTrainer = await as(tok.trainerUser).get(`/members/${id}`).expect(200);
    expect(asTrainer.body).toMatchObject({ guardianName: null, guardianPhone: null, guardianRelation: null, emergencyContactName: null, emergencyContactPhone: null, contactsHidden: true });
    const edited = await as(tok.rec).patch(`/members/${id}`, { identityType: 'PASSPORT', identityNumber: 'a1 234 567', guardianName: '' }).expect(200);
    // Reception can enter the number but not read it back; the owner (member.identity.read) can.
    expect(edited.body).toMatchObject({ identityType: 'PASSPORT', identityNumber: null, identityOnFile: true, guardianName: null });
    const asOwner = await as(tok.owner).get(`/members/${id}`).expect(200);
    expect(asOwner.body).toMatchObject({ identityNumber: 'A1234567', identityOnFile: true });
    await as(tok.rec).patch(`/members/${id}`, { identityNumber: 'B7654321' }).expect(400);
  });
  // MEM-ADD-004: member photo, required details from the settings, packages that need a guardian.
  const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAAABJRU5ErkJggg==';

  it('asks for the details the settings require when a member is added, with an override and a reason', async () => {
    const set = await as(tok.owner).put('/subscription-settings', {
      requireIdentity: false, requireGuardianForMinors: false, ptRequiresGymMembership: false, requirePhoto: true, requireEmergencyContact: true,
    }).expect(200);
    expect(set.body).toMatchObject({ requirePhoto: true, requireGender: false, requireBirthDate: false, requireEmergencyContact: true });
    const options = await as(tok.rec).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(options.body.settings).toMatchObject({ requirePhoto: true, requireEmergencyContact: true });

    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member(), overrideReason: 'بدون صورة' }, idem()).expect(403);
    await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: member() }, idem()).expect(400);
    const overridden = await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: member(), overrideReason: 'الكاميرا معطلة' }, idem()).expect(201);
    expect(overridden.body.overridden).toEqual(['PHOTO_REQUIRED', 'EMERGENCY_CONTACT_REQUIRED']);

    const complete = member({ photo: PHOTO, emergencyContactName: 'الأخ', emergencyContactPhone: '+249950077777' });
    const saved = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: complete }, idem()).expect(201);
    expect(saved.body.overridden).toEqual([]);
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member({ photo: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }) }, idem()).expect(400);

    // Quick registration follows the same settings.
    const quick = { fullName: 'تسجيل بالصورة', phone: nextPhone(), homeBranchId: ids.b1, emergencyContactName: 'الأم', emergencyContactPhone: '+249950066666' };
    await as(tok.rec).post('/members', quick).expect(403);
    const quickSaved = await as(tok.rec).post('/members', { ...quick, photo: PHOTO }).expect(201);
    expect((await as(tok.rec).get(`/members/${quickSaved.body.id}`).expect(200)).body.hasPhoto).toBe(true);

    await as(tok.owner).put('/subscription-settings', { requirePhoto: false, requireEmergencyContact: false }).expect(200);
  });

  it('shows the member photo to staff who can open the member and lets reception change it', async () => {
    const saved = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member({ photo: PHOTO }) }, idem()).expect(201);
    const id = saved.body.member.id;
    expect((await as(tok.rec).get(`/members/${id}`).expect(200)).body.hasPhoto).toBe(true);
    expect((await as(tok.trainerUser).get(`/members/${id}/photo`).expect(200)).body).toMatchObject({ image: PHOTO });

    await as(tok.trainerUser).put(`/members/${id}/photo`, { image: PHOTO }).expect(403);
    await as(tok.rec).put(`/members/${id}/photo`, { image: 'not-a-picture' }).expect(400);
    await as(tok.rec).put(`/members/${id}/photo`, { image: `data:image/png;base64,${'A'.repeat(120_000)}` }).expect(400);
    const replaced = await as(tok.rec).put(`/members/${id}/photo`, { image: PHOTO.replace('image/png', 'image/webp') }).expect(200);
    expect(replaced.body.image.startsWith('data:image/webp;')).toBe(true);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MEMBER_PHOTO_UPDATED', entityId: id } });
    expect(JSON.stringify(audit.data ?? {})).not.toContain('base64');

    expect((await as(tok.rec).del(`/members/${id}/photo`).expect(200)).body).toEqual({ removed: true });
    await as(tok.rec).get(`/members/${id}/photo`).expect(404);
    expect((await as(tok.rec).get(`/members/${id}`).expect(200)).body.hasPhoto).toBe(false);
    expect((await as(tok.rec).del(`/members/${id}/photo`).expect(200)).body).toEqual({ removed: false });

    // Staff of another branch do not see the member, nor the photo.
    const other = await staffWithToken(app, prisma, '+249950000006', [{ role: 'RECEPTIONIST', branchId: ids.b2 }]);
    await as(other.token).get(`/members/${id}/photo`).expect(404);
  });

  it('needs a guardian for a package marked so, whatever the age, and nobody can override it', async () => {
    const created = await as(tok.owner).post('/plans', { name: 'باقة الأطفال', durationDays: 30, price: '8000.00', access: 'HOME_BRANCH', typeId: ids.gymType, guardianRequired: true }).expect(201);
    expect(created.body.guardianRequired).toBe(true);
    const kids = created.body.id;
    const options = await as(tok.rec).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(options.body.plans.find((p: { id: string }) => p.id === kids)).toMatchObject({ guardianRequired: true });
    const quote = await as(tok.rec).post('/enrollments/quote', { branchId: ids.b1, planId: kids, birthDate: '1990-01-01', hasGuardian: false }).expect(200);
    expect(quote.body.issues).toEqual([expect.objectContaining({ code: 'PLAN_GUARDIAN_REQUIRED', overridable: false })]);

    const body = (extra: object = {}) => ({ branchId: ids.b1, member: member(extra), subscription: { planId: kids, paymentMode: 'PARTIAL', payments: [] } });
    await as(tok.owner).post('/enrollments', { ...body(), overrideReason: 'test' }, idem()).expect(400);
    await as(tok.rec).post('/enrollments', body({ guardianName: 'الأب', guardianPhone: '+249950055555' }), idem()).expect(201);

    // A sale from the profile checks the member as stored.
    const plain = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member() }, idem()).expect(201);
    await as(tok.owner).post('/subscriptions', { memberId: plain.body.member.id, planId: kids, branchId: ids.b1, overrideReason: 'test' }, idem()).expect(400);

    const off = await as(tok.owner).patch(`/plans/${kids}`, { guardianRequired: false }).expect(200);
    expect(off.body.guardianRequired).toBe(false);
    await as(tok.rec).post('/subscriptions', { memberId: plain.body.member.id, planId: kids, branchId: ids.b1 }, idem()).expect(201);
  });
  // REF-001: invite a friend.
  it('invites a friend: off until turned on, counted against the package, one visit, reward on the first paid subscription', async () => {
    const plan = await as(tok.owner).post('/plans', { name: 'جيم مع دعوتين', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, guestPasses: 2 }).expect(201);
    expect(plan.body.guestPasses).toBe(2);
    const inviter = await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member(),
      subscription: { planId: plan.body.id, paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '15000.00' }] },
    }, idem()).expect(201);
    const inviterId = inviter.body.member.id;
    const inviterSub = await prisma.subscription.findFirstOrThrow({ where: { memberId: inviterId } });
    expect(inviterSub.guestPassesTotal).toBe(2);
    const friend = (extra: object = {}) => ({ branchId: ids.b1, fullName: 'صديق مدعو', phone: nextPhone(), source: 'دعوة صديق', ...extra });

    // Off by default.
    const off = await as(tok.rec).get(`/leads/invite-allowance?branchId=${ids.b1}&memberId=${inviterId}`).expect(200);
    expect(off.body).toMatchObject({ enabled: false, total: 2, used: 0, remaining: 2, subscriptionId: inviterSub.id });
    await as(tok.rec).post('/leads', friend({ referredByMemberId: inviterId })).expect(400);
    const set = await as(tok.owner).put('/subscription-settings', { inviteFriendEnabled: true, inviteValidDays: 3, referralRewardDays: 5 }).expect(200);
    expect(set.body).toMatchObject({ inviteFriendEnabled: true, inviteValidDays: 3, referralRewardDays: 5 });

    const firstFriend = friend({ referredByMemberId: inviterId });
    const lead = await as(tok.rec).post('/leads', firstFriend).expect(201);
    expect(lead.body).toMatchObject({ referredByMemberId: inviterId, source: 'دعوة صديق', status: 'NEW', inviteSubscriptionId: inviterSub.id, inviteUsedAt: null });
    expect(lead.body.inviteCode).toMatch(/^INV-[A-HJ-NP-Z2-9]{8}$/);
    expect(new Date(lead.body.inviteExpiresAt).getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'LEAD_CREATED', entityId: lead.body.id } });
    expect(audit.data).toMatchObject({ referredByMemberId: inviterId, inviteSubscriptionId: inviterSub.id });
    const card = await as(tok.rec).get(`/leads/${lead.body.id}/invite-card`).expect(200);
    expect(card.body).toMatchObject({ code: lead.body.inviteCode, usedAt: null });
    expect(card.body.image).toMatch(/^data:image\/png;base64,/);

    // One visit, at the inviting branch only.
    await as(tok.owner).post('/check-ins', { branchId: ids.b2, inviteCode: lead.body.inviteCode }).expect(201)
      .then((r) => expect(r.body).toMatchObject({ result: 'DENIED', reason: 'INVITE_NOT_FOUND', guest: null }));
    const visit = await as(tok.rec).post('/check-ins', { branchId: ids.b1, inviteCode: lead.body.inviteCode }).expect(201);
    expect(visit.body).toMatchObject({ result: 'ALLOWED', reason: 'OK', member: null, guest: { leadId: lead.body.id, fullName: 'صديق مدعو', invitedBy: 'عضو جديد' } });
    const again = await as(tok.rec).post('/check-ins', { branchId: ids.b1, inviteCode: lead.body.inviteCode }).expect(201);
    expect(again.body).toMatchObject({ result: 'DENIED', reason: 'INVITE_USED' });
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.body.id } })).status).toBe('TRIAL');
    const list = await as(tok.rec).get(`/check-ins?branchId=${ids.b1}`).expect(200);
    expect(list.body.items.find((i: { id: string }) => i.id === visit.body.decisionId)).toMatchObject({ method: 'INVITE', guestName: 'صديق مدعو', member: null });
    await as(tok.rec).post('/check-ins', { branchId: ids.b1, inviteCode: 'INV-AAAAAAAA' }).expect(201)
      .then((r) => expect(r.body.reason).toBe('INVITE_NOT_FOUND'));

    // The second invitation is the last one; an ended pass is refused at the door.
    const second = await as(tok.rec).post('/leads', friend({ referredByMemberId: inviterId })).expect(201);
    await as(tok.rec).post('/leads', friend({ referredByMemberId: inviterId })).expect(400);
    const left = await as(tok.rec).get(`/leads/invite-allowance?branchId=${ids.b1}&memberId=${inviterId}`).expect(200);
    expect(left.body).toMatchObject({ enabled: true, validDays: 3, rewardDays: 5, total: 2, used: 2, remaining: 0 });
    await prisma.lead.update({ where: { id: second.body.id }, data: { inviteExpiresAt: new Date(Date.now() - 1000) } });
    await as(tok.rec).post('/check-ins', { branchId: ids.b1, inviteCode: second.body.inviteCode }).expect(201)
      .then((r) => expect(r.body.reason).toBe('INVITE_EXPIRED'));

    // A lead without an inviter needs nothing; an unknown, unseen or already-member case is refused.
    const plain = await as(tok.rec).post('/leads', friend()).expect(201);
    expect(plain.body).toMatchObject({ referredByMemberId: null, inviteCode: null });
    await as(tok.rec).post('/leads', friend({ referredByMemberId: '00000000-0000-4000-8000-000000000000' })).expect(400);
    const other = await staffWithToken(app, prisma, '+249950000007', [{ role: 'RECEPTIONIST', branchId: ids.b2 }]);
    await as(other.token).post('/leads', friend({ branchId: ids.b2, referredByMemberId: inviterId })).expect(400);
    await as(other.token).get(`/leads/invite-allowance?branchId=${ids.b2}&memberId=${inviterId}`).expect(404);

    // The friend registers through the add-member form: the lead closes, and their first paid sale gives the reward once.
    const joined = await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member({ fullName: 'صديق مدعو', phone: firstFriend.phone }),
      subscription: { planId: ids.gym, paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '15000.00' }] },
    }, idem()).expect(201);
    const closed = await prisma.lead.findUniqueOrThrow({ where: { id: lead.body.id } });
    expect(closed).toMatchObject({ status: 'CONVERTED', convertedMemberId: joined.body.member.id, rewardDays: 5, rewardSubscriptionId: inviterSub.id });
    expect(closed.rewardGrantedAt).not.toBeNull();
    const extended = await prisma.subscription.findUniqueOrThrow({ where: { id: inviterSub.id } });
    expect(extended.endDate.getTime() - inviterSub.endDate.getTime()).toBe(5 * 86_400_000);
    expect(await prisma.auditLog.count({ where: { action: 'REFERRAL_REWARD_GRANTED', entityId: inviterSub.id } })).toBe(1);
    await as(tok.rec).post('/check-ins', { branchId: ids.b1, inviteCode: lead.body.inviteCode }).expect(201)
      .then((r) => expect(r.body.reason).toBe('INVITE_CLOSED'));
    await as(tok.owner).post('/subscriptions', { memberId: joined.body.member.id, planId: ids.gym, branchId: ids.b1 }, idem()).expect(201);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: inviterSub.id } })).endDate).toEqual(extended.endDate);
    await as(tok.rec).post('/leads', friend({ phone: firstFriend.phone, referredByMemberId: inviterId })).expect(409);
  });

  // SUB-INVITES-01: Subscription settings → 11. Invitation policy.
  it('applies the invitation policy: pass unit and branch, guest and staff limits with override, a national ID used before', async () => {
    const start = (await as(tok.owner).get('/subscription-settings').expect(200)).body;
    expect(start).toMatchObject({
      invitePassEnabled: true, inviteValidUnit: 'DAYS', inviteAnyBranch: false, guestInviteLimitEnabled: false, guestInviteMax: 2,
      guestInviteReset: 'CALENDAR_MONTH', staffInviteLimitEnabled: false, staffInviteMax: 10, staffInvitePeriod: 'MONTH',
      staffReinviteBlock: false, inviteNationalIdPolicy: 'ALLOW',
    });
    await as(tok.owner).put('/subscription-settings', { inviteValidDays: 100 }).expect(400);
    await as(tok.owner).put('/subscription-settings', { guestInviteMax: 0 }).expect(400);
    await as(tok.owner).put('/subscription-settings', { inviteNationalIdPolicy: 'MAYBE' }).expect(400);
    await as(tok.rec).put('/subscription-settings', { staffReinviteBlock: true }).expect(403);

    const plan = await as(tok.owner).post('/plans', { name: 'جيم بعشر دعوات', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, guestPasses: 10 }).expect(201);
    const inviter = await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member({ fullName: 'عضو يدعو كثيراً' }),
      subscription: { planId: plan.body.id, paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '15000.00' }] },
    }, idem()).expect(201);
    const inviterId = inviter.body.member.id;
    const invite = (token: string, extra: object = {}) =>
      as(token).post('/leads', { branchId: ids.b1, fullName: 'ضيف السياسة', phone: nextPhone(), source: 'دعوة صديق', referredByMemberId: inviterId, ...extra });

    // A pass in hours, accepted at any branch.
    await as(tok.owner).put('/subscription-settings', { inviteFriendEnabled: true, inviteValidUnit: 'HOURS', inviteValidDays: 2, inviteAnyBranch: true }).expect(200);
    const hourly = (await invite(tok.rec).expect(201)).body;
    const ends = new Date(hourly.inviteExpiresAt).getTime();
    expect(ends).toBeGreaterThan(Date.now() + 1.9 * 3600_000);
    expect(ends).toBeLessThan(Date.now() + 2.1 * 3600_000);
    await as(tok.owner).post('/check-ins', { branchId: ids.b2, inviteCode: hourly.inviteCode }).expect(201)
      .then((r) => expect(r.body).toMatchObject({ result: 'ALLOWED' }));

    // With the pass off, the invitation is a lead with no code.
    await as(tok.owner).put('/subscription-settings', { invitePassEnabled: false, inviteValidUnit: 'DAYS', inviteValidDays: 7, inviteAnyBranch: false }).expect(200);
    const noPass = (await invite(tok.rec).expect(201)).body;
    expect(noPass).toMatchObject({ inviteCode: null, inviteExpiresAt: null, referredByMemberId: inviterId });
    expect((await as(tok.rec).get(`/leads/invite-allowance?branchId=${ids.b1}&memberId=${inviterId}`).expect(200)).body).toMatchObject({ passEnabled: false, validUnit: 'DAYS' });
    await as(tok.owner).put('/subscription-settings', { invitePassEnabled: true }).expect(200);

    // The same guest at most twice a month. The owner holds lead.invite.override and passes with a reason; the desk cannot.
    await as(tok.owner).put('/subscription-settings', { guestInviteLimitEnabled: true, guestInviteMax: 2 }).expect(200);
    const guestPhone = nextPhone();
    await invite(tok.rec, { phone: guestPhone }).expect(201);
    await invite(tok.manager, { phone: guestPhone }).expect(201);
    expect((await invite(tok.rec, { phone: guestPhone }).expect(409)).body.message).toContain('the limit is 2');
    expect((await invite(tok.owner, { phone: guestPhone }).expect(409)).body.message).toContain('Write an override reason');
    const passed = (await invite(tok.owner, { phone: guestPhone, overrideReason: 'ضيف مهم' }).expect(201)).body;
    const passedAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'LEAD_CREATED', entityId: passed.id } });
    expect(passedAudit.data).toMatchObject({ overridden: ['GUEST_LIMIT'], overrideReason: 'ضيف مهم' });
    // A national ID matches the guest too, whatever spaces it is written with.
    const idGuest = '29001011234567';
    await invite(tok.rec, { nationalId: idGuest }).expect(201);
    await invite(tok.rec, { nationalId: ` ${idGuest} ` }).expect(201);
    expect((await invite(tok.rec, { nationalId: idGuest }).expect(409)).body.message).toContain('the limit is 2');
    await as(tok.owner).put('/subscription-settings', { guestInviteLimitEnabled: false }).expect(200);

    // A national ID used before: a warning asks for a confirmation, a block refuses.
    await as(tok.owner).put('/subscription-settings', { inviteNationalIdPolicy: 'WARN' }).expect(200);
    expect((await invite(tok.rec, { nationalId: idGuest }).expect(409)).body.message).toContain('Confirm to invite anyway');
    await invite(tok.rec, { nationalId: idGuest, confirmNationalId: true }).expect(201);
    await as(tok.owner).put('/subscription-settings', { inviteNationalIdPolicy: 'BLOCK' }).expect(200);
    await invite(tok.rec, { nationalId: idGuest, confirmNationalId: true }).expect(409);
    await as(tok.owner).put('/subscription-settings', { inviteNationalIdPolicy: 'ALLOW' }).expect(200);

    // Staff: one invitation a day each here, and no second invitation of a guest they invited before.
    await as(tok.owner).put('/subscription-settings', { staffInviteLimitEnabled: true, staffInviteMax: 1, staffInvitePeriod: 'DAY' }).expect(200);
    expect((await invite(tok.rec).expect(409)).body.message).toContain('the limit is 1');
    await as(tok.owner).put('/subscription-settings', { staffInviteLimitEnabled: false, staffReinviteBlock: true }).expect(200);
    expect((await invite(tok.rec, { phone: guestPhone }).expect(409)).body.message).toContain('You invited this guest before');
    await invite(tok.owner).expect(201);

    // The leads list shows who invited each friend.
    const listed = await as(tok.rec).get(`/leads?branchId=${ids.b1}&page=1&pageSize=50`).expect(200);
    expect(listed.body.items.find((l: { id: string }) => l.id === passed.id)).toMatchObject({ referredBy: { fullName: 'عضو يدعو كثيراً' } });
    // Back to how the earlier tests left it.
    await as(tok.owner).put('/subscription-settings', { staffReinviteBlock: false, inviteFriendEnabled: start.inviteFriendEnabled, inviteValidDays: start.inviteValidDays }).expect(200);
  });

  // SUB-INVITES-02: override requests to a manager, the guest's WhatsApp agreement, the visit events and the rating page.
  it('sends a stopped invitation for approval, records the guest agreement, and lets the guest rate the visit once', async () => {
    const start = (await as(tok.owner).get('/subscription-settings').expect(200)).body;
    expect(start.inviteOverrideRequestsEnabled).toBe(false);
    const plan = await as(tok.owner).post('/plans', { name: 'جيم بدعوات للطلبات', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, guestPasses: 10 }).expect(201);
    const inviter = await as(tok.rec).post('/enrollments', {
      branchId: ids.b1, member: member({ fullName: 'عضو يطلب تجاوزاً' }),
      subscription: { planId: plan.body.id, paymentMode: 'FULL', payments: [{ method: 'CARD', amount: '15000.00' }] },
    }, idem()).expect(201);
    const inviterId = inviter.body.member.id;
    const guest = (extra: object = {}) => ({ branchId: ids.b1, fullName: 'ضيف الطلب', phone: nextPhone(), source: 'دعوة صديق', referredByMemberId: inviterId, ...extra });
    await as(tok.owner).put('/subscription-settings', { inviteFriendEnabled: true, guestInviteLimitEnabled: true, guestInviteMax: 1 }).expect(200);

    // The guest's agreement to WhatsApp is recorded with the invitation, and the invitation is an event.
    const first = guest({ whatsappConsent: true });
    const lead = (await as(tok.rec).post('/leads', first).expect(201)).body;
    expect(await prisma.whatsappConsent.findUniqueOrThrow({ where: { phone_kind: { phone: first.phone, kind: 'SERVICE' } } })).toMatchObject({ status: 'GRANTED', source: 'STAFF' });
    expect(await prisma.outboxEvent.count({ where: { eventType: 'crm.lead.invite_created', aggregateId: lead.id } })).toBe(1);

    // Requests off: the limit stops the desk. On: the desk can send a request with a reason.
    const again = guest({ phone: first.phone });
    expect((await as(tok.rec).post('/leads', again).expect(409)).body.message).not.toContain('Send an override request');
    await as(tok.owner).put('/subscription-settings', { inviteOverrideRequestsEnabled: true }).expect(200);
    expect((await as(tok.rec).post('/leads', again).expect(409)).body.message).toContain('Send an override request');
    await as(tok.rec).post('/leads/invite-override-requests', { invite: guest(), reason: 'ضيف جديد' }).expect(409);
    await as(tok.rec).post('/leads/invite-override-requests', { invite: again, reason: 'x' }).expect(400);
    const asked = (await as(tok.rec).post('/leads/invite-override-requests', { invite: again, reason: 'ضيف مهم للنادي' }).expect(201)).body;
    expect(asked).toMatchObject({ status: 'PENDING', rules: ['GUEST_LIMIT'], guestPhone: first.phone, referredBy: { id: inviterId, fullName: 'عضو يطلب تجاوزاً' }, leadId: null });

    // The approvals center: the owner decides it, the desk may only withdraw it.
    const center = (token: string) => as(token).get('/approvals?status=PENDING&type=INVITE_OVERRIDE').expect(200);
    expect((await center(tok.owner)).body.items.find((i: { id: string }) => i.id === asked.id)).toMatchObject({ type: 'INVITE_OVERRIDE', subject: 'ضيف الطلب', actions: { approve: true, reject: true, withdraw: false }, link: { kind: 'leads' } });
    expect((await center(tok.rec)).body.items.find((i: { id: string }) => i.id === asked.id)).toMatchObject({ actions: { approve: false, reject: false, withdraw: true } });
    await as(tok.rec).post(`/leads/invite-override-requests/${asked.id}/approve`, {}).expect(403);
    const approved = (await as(tok.owner).post(`/leads/invite-override-requests/${asked.id}/approve`, {}).expect(200)).body;
    expect(approved).toMatchObject({ status: 'APPROVED', decidedById: ids.owner });
    const made = await prisma.lead.findUniqueOrThrow({ where: { id: approved.leadId } });
    expect(made).toMatchObject({ phone: first.phone, createdById: ids.rec, referredByMemberId: inviterId });
    expect((await prisma.auditLog.findFirstOrThrow({ where: { action: 'LEAD_CREATED', entityId: made.id } })).data).toMatchObject({ overridden: ['GUEST_LIMIT'], overrideRequestId: asked.id, approvedById: ids.owner });
    await as(tok.owner).post(`/leads/invite-override-requests/${asked.id}/approve`, {}).expect(409);

    // A rejection needs a note; the requester withdraws another.
    const second = (await as(tok.rec).post('/leads/invite-override-requests', { invite: guest({ phone: first.phone }), reason: 'مرة أخرى' }).expect(201)).body;
    await as(tok.owner).post(`/leads/invite-override-requests/${second.id}/reject`, {}).expect(400);
    expect((await as(tok.owner).post(`/leads/invite-override-requests/${second.id}/reject`, { note: 'يكفي هذا الشهر' }).expect(200)).body).toMatchObject({ status: 'REJECTED', decisionNote: 'يكفي هذا الشهر' });
    const third = (await as(tok.rec).post('/leads/invite-override-requests', { invite: guest({ phone: first.phone }), reason: 'سأسحبه' }).expect(201)).body;
    await as(tok.owner).post(`/leads/invite-override-requests/${third.id}/withdraw`).expect(404);
    expect((await as(tok.rec).post(`/leads/invite-override-requests/${third.id}/withdraw`).expect(200)).body.status).toBe('CANCELLED');

    // The visit gives the guest a rating link and two events (to the inviter, and the rating message).
    await as(tok.rec).post('/check-ins', { branchId: ids.b1, inviteCode: lead.inviteCode }).expect(201)
      .then((r) => expect(r.body.result).toBe('ALLOWED'));
    const visited = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
    expect(visited.ratingToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await prisma.outboxEvent.count({ where: { aggregateId: lead.id, eventType: { in: ['crm.lead.invite_visited', 'crm.lead.invite_rating'] } } })).toBe(2);

    // The rating page needs no sign-in, rates once, and shows only the first name, the club and the branch.
    const page = (await request(app.getHttpServer()).get(`/invite-ratings/${visited.ratingToken}`).expect(200)).body;
    expect(page).toEqual({ gymName: 'ARIMAS GYM', branchName: 'فرع التسجيل', guestFirstName: 'ضيف', rated: false });
    await request(app.getHttpServer()).get('/invite-ratings/not-a-token').expect(404);
    await request(app.getHttpServer()).post(`/invite-ratings/${visited.ratingToken}`).send({ score: 6 }).expect(400);
    await request(app.getHttpServer()).post(`/invite-ratings/${visited.ratingToken}`).send({ score: 5, comment: ' مكان رائع ' }).expect(204);
    await request(app.getHttpServer()).post(`/invite-ratings/${visited.ratingToken}`).send({ score: 1 }).expect(409);
    expect((await request(app.getHttpServer()).get(`/invite-ratings/${visited.ratingToken}`).expect(200)).body.rated).toBe(true);
    expect(await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({ ratingScore: 5, ratingComment: 'مكان رائع' });

    // Back to how the earlier tests left it.
    await as(tok.owner).put('/subscription-settings', { inviteOverrideRequestsEnabled: false, guestInviteLimitEnabled: false, inviteFriendEnabled: start.inviteFriendEnabled }).expect(200);
  });

  // MEM-ADD-005: the owner's add-member layout, member email, optional phone and the invite code on the form.
  it('earns points on a paid sale and a visit, swaps them for free days, changes them by hand, and takes them back', async () => {
    // SUB-POINTS-01: off and at zero until the owner sets them.
    const start = (await as(tok.owner).get('/subscription-settings').expect(200)).body;
    expect(start).toMatchObject({ pointsEnabled: false, pointsPerVisit: 0, pointsPerFreeDay: 100, pointsExpiryDays: 365 });
    const plan = await as(tok.owner).post('/plans', { name: 'جيم بالنقاط', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, points: 250 }).expect(201);
    expect(plan.body.points).toBe(250);
    const sell = (identityNumber: string) => as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: member({ identityType: 'OTHER', identityNumber }),
      subscription: { planId: plan.body.id, paymentMode: 'FULL', payments: [{ method: 'CARD', amount: '15000.00' }] },
    }, idem()).expect(201);

    // Off: a sale earns nothing and the acts are refused.
    const quiet = await sell('PTS-0001');
    const quietPoints = await as(tok.owner).get(`/members/${quiet.body.member.id}/points`).expect(200);
    expect(quietPoints.body).toMatchObject({ enabled: false, balance: 0, entries: [], canRedeem: true, canAdjust: true });
    await as(tok.owner).post(`/members/${quiet.body.member.id}/points/adjust`, { points: 10, reason: 'تجربة' }).expect(409);

    await as(tok.owner).put('/subscription-settings', { pointsEnabled: true, pointsPerVisit: 10, pointsPerFreeDay: 100 }).expect(200);
    const sold = await sell('PTS-0002');
    const memberId = sold.body.member.id;
    const subId = sold.body.subscription.id;
    const after = await as(tok.rec).get(`/members/${memberId}/points`).expect(200);
    expect(after.body).toMatchObject({ enabled: true, balance: 250, freeDaysAvailable: 2, canRedeem: false, canAdjust: false });
    expect(after.body.entries[0]).toMatchObject({ kind: 'SALE', points: 250, subscriptionId: subId });
    expect(after.body.nextExpiry).toMatchObject({ points: 250 });

    // A visit earns the visit points once a day.
    await as(tok.rec).post('/check-ins', { branchId: ids.b1, memberId }).expect(201);
    await as(tok.rec).post('/check-ins', { branchId: ids.b1, memberId }).expect(201);
    expect((await as(tok.owner).get(`/members/${memberId}/points`).expect(200)).body.balance).toBe(260);

    // Free days: the reception needs the permission; the cost has to fit the balance.
    await as(tok.rec).post(`/members/${memberId}/points/redeem`, { days: 1 }).expect(403);
    await as(tok.owner).post(`/members/${memberId}/points/redeem`, { days: 3 }).expect(409);
    const before = await prisma.subscription.findUniqueOrThrow({ where: { id: subId }, select: { endDate: true } });
    const redeemed = await as(tok.owner).post(`/members/${memberId}/points/redeem`, { days: 2 }).expect(200);
    expect(redeemed.body).toMatchObject({ balance: 60, freeDaysAvailable: 0 });
    expect(redeemed.body.entries[0]).toMatchObject({ kind: 'REDEEM', points: -200, reason: '2', subscriptionId: subId });
    const extended = await prisma.subscription.findUniqueOrThrow({ where: { id: subId }, select: { endDate: true } });
    expect(extended.endDate.getTime() - before.endDate.getTime()).toBe(2 * 86_400_000);
    expect(await prisma.auditLog.count({ where: { action: 'MEMBER_POINTS_REDEEMED', entityId: subId } })).toBe(1);

    // By hand: with a reason, and never below zero.
    await as(tok.rec).post(`/members/${memberId}/points/adjust`, { points: 40, reason: 'هدية' }).expect(403);
    await as(tok.owner).post(`/members/${memberId}/points/adjust`, { points: 40, reason: 'ab' }).expect(400);
    await as(tok.owner).post(`/members/${memberId}/points/adjust`, { points: -100, reason: 'خصم كبير' }).expect(409);
    const added = await as(tok.owner).post(`/members/${memberId}/points/adjust`, { points: 40, reason: 'هدية العيد' }).expect(200);
    expect(added.body.balance).toBe(100);

    // A cancelled sale takes back what is left of its own points (250 earned, 200 of them spent first).
    await as(tok.owner).post(`/subscriptions/${subId}/cancel`, { reason: 'إلغاء للتجربة' }).expect(200);
    const back = await as(tok.owner).get(`/members/${memberId}/points`).expect(200);
    expect(back.body.balance).toBe(50);
    expect(back.body.entries[0]).toMatchObject({ kind: 'REVERSE', points: -50, subscriptionId: subId });
    const member_ = await prisma.member.findUniqueOrThrow({ where: { id: memberId }, select: { pointsBalance: true } });
    expect(member_.pointsBalance).toBe(50);

    // Points end on their last day plus one.
    await prisma.memberPointEntry.updateMany({ where: { memberId, remaining: { gt: 0 } }, data: { expiresOn: new Date('2020-01-01T00:00:00.000Z') } });
    expect(await app.get(MemberPointsExpiryService).expireDue()).toBeGreaterThanOrEqual(50);
    const ended = await as(tok.owner).get(`/members/${memberId}/points`).expect(200);
    expect(ended.body).toMatchObject({ balance: 0, nextExpiry: null });
    expect(ended.body.entries[0]).toMatchObject({ kind: 'EXPIRE', points: -50 });

    await as(tok.owner).put('/subscription-settings', { pointsEnabled: false, pointsPerVisit: 0 }).expect(200);
  });

  it('matches the owner\'s picture: renewals earn within the days, and points come off a price at a currency rate', async () => {
    // SUB-POINTS-01: the switches of the picture start off.
    const start = (await as(tok.owner).get('/subscription-settings').expect(200)).body;
    expect(start).toMatchObject({ pointsRenewalEnabled: false, pointsRenewalDays: 7, pointsReminderEnabled: false, pointsInviteEnabled: false, pointsPerInvite: 100 });
    await as(tok.owner).put('/subscription-settings', { pointsEnabled: true, pointsRenewalDays: 91 }).expect(400);
    await as(tok.owner).put('/subscription-settings', { pointsEnabled: true }).expect(200);
    const plan = await as(tok.owner).post('/plans', { name: 'جيم بنقاط التجديد', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, points: 100 }).expect(201);
    const first = await as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: member({ identityType: 'OTHER', identityNumber: 'PTS-0101' }),
      subscription: { planId: plan.body.id, paymentMode: 'FULL', payments: [{ method: 'CARD', amount: '15000.00' }] },
    }, idem()).expect(201);
    const memberId = first.body.member.id;
    const balance = async () => (await as(tok.owner).get(`/members/${memberId}/points`).expect(200)).body.balance as number;
    const renew = (extra: object = {}) => as(tok.owner).post('/subscriptions', { memberId, planId: plan.body.id, branchId: ids.b1, ...extra }, idem());
    expect(await balance()).toBe(100);

    // A renewal earns nothing while its switch is off, nor with more days left than the setting.
    await renew().expect(201);
    expect(await balance()).toBe(100);
    await as(tok.owner).put('/subscription-settings', { pointsRenewalEnabled: true, pointsRenewalDays: 7 }).expect(200);
    await renew().expect(201);
    expect(await balance()).toBe(100);
    await as(tok.owner).put('/subscription-settings', { pointsRenewalDays: 0 }).expect(200);
    await renew().expect(201);
    expect(await balance()).toBe(200);
    await as(tok.owner).put('/subscription-settings', { pointsRenewalEnabled: false }).expect(200);

    // Rates: the settings' permission; one active rate a currency.
    await as(tok.rec).post('/subscription-settings/point-rates', { currency: 'SDG', amount: '10.00', points: 1 }).expect(403);
    await as(tok.owner).post('/subscription-settings/point-rates', { currency: 'SD', amount: '10.00', points: 1 }).expect(400);
    const r1 = await as(tok.owner).post('/subscription-settings/point-rates', { currency: 'SDG', amount: '10.00', points: 1 }).expect(201);
    const r2 = await as(tok.owner).post('/subscription-settings/point-rates', { currency: 'SDG', amount: '5.00', points: 1 }).expect(201);
    await as(tok.owner).patch(`/subscription-settings/point-rates/${r1.body.id}`, { isActive: true }).expect(200);
    const listed = await as(tok.owner).get('/subscription-settings/point-rates').expect(200);
    expect(listed.body.currencies).toContain('SDG');
    expect(listed.body.rates.filter((r: { isActive: boolean }) => r.isActive).map((r: { id: string }) => r.id)).toEqual([r1.body.id]);
    expect((await as(tok.owner).get(`/members/${memberId}/points`).expect(200)).body.discountRates).toEqual([{ currency: 'SDG', amount: '10.00', points: 1 }]);

    // A sale takes 150 points off its price (1,500 at 10 a point), with the permission and within the balance.
    await renew({ pointsUsed: 150 }).expect(201);
    const used = await prisma.subscription.findFirstOrThrow({ where: { memberId, pointsUsed: 150 }, select: { id: true, price: true, pointsDiscount: true } });
    expect(used.price.toFixed(2)).toBe('13500.00');
    expect(used.pointsDiscount.toFixed(2)).toBe('1500.00');
    expect(await balance()).toBe(50);
    await as(tok.rec).post('/subscriptions', { memberId, planId: plan.body.id, branchId: ids.b1, pointsUsed: 10 }, idem()).expect(403);
    await renew({ pointsUsed: 100 }).expect(409);
    const history = (await as(tok.owner).get(`/members/${memberId}/points`).expect(200)).body.entries;
    expect(history[0]).toMatchObject({ kind: 'DISCOUNT', points: -150, reason: '1500.00 SDG', subscriptionId: used.id });

    // Cancelling that sale gives the points back.
    await as(tok.owner).post(`/subscriptions/${used.id}/cancel`, { reason: 'إلغاء للتجربة' }).expect(200);
    expect(await balance()).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: 'MEMBER_POINTS_RETURNED', entityId: used.id } })).toBe(1);

    await as(tok.owner).del(`/subscription-settings/point-rates/${r1.body.id}`).expect(204);
    await as(tok.owner).del(`/subscription-settings/point-rates/${r2.body.id}`).expect(204);
    await as(tok.owner).put('/subscription-settings', { pointsEnabled: false, pointsRenewalDays: 7 }).expect(200);
  });

  it('reports the reasons and fees of a period (SUB-REASONS-02)', async () => {
    await as(tok.owner).put('/subscription-settings', { discountReasonMode: 'OPTIONAL' }).expect(200);
    const plan = await as(tok.owner).post('/plans', { name: 'جيم تقرير الأسباب', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType }).expect(201);
    const first = await as(tok.owner).post('/enrollments', {
      branchId: ids.b1,
      member: member({ identityType: 'OTHER', identityNumber: 'RSN-0201' }),
      subscription: { planId: plan.body.id, paymentMode: 'FULL', payments: [{ method: 'CARD', amount: '15000.00' }] },
    }, idem()).expect(201);
    const memberId = first.body.member.id;
    // A sale 3,000 below the package price, with its reason; the discount itself is kept from now on.
    const sold = await as(tok.owner).post('/subscriptions', { memberId, planId: plan.body.id, branchId: ids.b1, price: '12000.00', discountReason: 'عرض تقرير الأسباب' }, idem()).expect(201);
    const kept = await prisma.subscription.findUniqueOrThrow({ where: { id: sold.body.id }, select: { discountAmount: true } });
    expect(kept.discountAmount?.toFixed(2)).toBe('3000.00');
    const full = await prisma.subscription.findFirstOrThrow({ where: { memberId, id: { not: sold.body.id } }, select: { discountAmount: true } });
    expect(full.discountAmount?.toFixed(2)).toBe('0.00');
    await as(tok.owner).post(`/subscriptions/${sold.body.id}/cancel`, { reason: 'إلغاء تقرير الأسباب' }).expect(200);

    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const url = `/reports/reasons?from=${day(-2)}&to=${day(2)}&branchId=${ids.b1}`;
    await as(tok.rec).get(url).expect(403);
    await as(tok.owner).get(`/reports/reasons?from=${day(2)}&to=${day(-2)}&branchId=${ids.b1}`).expect(400);
    await as(tok.owner).get(`/reports/reasons?from=2024-01-01&to=2025-06-01&branchId=${ids.b1}`).expect(400);
    const report = await as(tok.owner).get(url).expect(200);
    const branch = report.body.branches.find((b: { branch: { id: string } }) => b.branch.id === ids.b1);
    expect(branch.reasons).toContainEqual({ kind: 'DISCOUNT', reason: 'عرض تقرير الأسباب', count: 1, currency: 'SDG', amount: '3000.00' });
    expect(branch.reasons).toContainEqual({ kind: 'CANCEL', reason: 'إلغاء تقرير الأسباب', count: 1, currency: 'SDG', amount: '12000.00' });
    expect(report.body.total.reasons).toContainEqual({ kind: 'DISCOUNT', reason: 'عرض تقرير الأسباب', count: 1, currency: 'SDG', amount: '3000.00' });
    expect(Array.isArray(report.body.total.fees)).toBe(true);
    await as(tok.owner).put('/subscription-settings', { discountReasonMode: 'HIDDEN' }).expect(200);
  });

  it('lets the owner customise the add-member screen: fields, buttons and rules, kept on the server too', async () => {
    const start = await as(tok.owner).get('/subscription-settings').expect(200);
    expect(start.body.addMemberLayout.fields).toMatchObject({ phone: 'REQUIRED', email: 'HIDDEN', inviteCode: 'HIDDEN', notes: 'OPTIONAL', gender: 'OPTIONAL' });
    expect(start.body.addMemberLayout.buttons).toMatchObject({ discount: 'SHOWN', installment: 'SHOWN', splitPayment: 'SHOWN', camera: 'SHOWN' });
    expect(start.body.addMemberLayout.rules).toEqual({ threeWordName: false });

    // Unknown keys, values a field does not allow, and staff without the settings permission are refused.
    await as(tok.owner).put('/subscription-settings', { addMemberLayout: { fields: { favouriteColour: 'REQUIRED' } } }).expect(400);
    await as(tok.owner).put('/subscription-settings', { addMemberLayout: { fields: { inviteCode: 'REQUIRED' } } }).expect(400);
    await as(tok.owner).put('/subscription-settings', { addMemberLayout: { fields: { phone: 'HIDDEN' } } }).expect(400);
    await as(tok.owner).put('/subscription-settings', { addMemberLayout: { buttons: { discount: 'MAYBE' } } }).expect(400);
    await as(tok.rec).put('/subscription-settings', { addMemberLayout: {} }).expect(403);

    await as(tok.owner).put('/subscription-settings', { inviteFriendEnabled: true, referralRewardDays: 5 }).expect(200);
    const set = await as(tok.owner).put('/subscription-settings', {
      addMemberLayout: {
        fields: { phone: 'OPTIONAL', email: 'REQUIRED', inviteCode: 'OPTIONAL', gender: 'REQUIRED', notes: 'HIDDEN' },
        buttons: { discount: 'HIDDEN', splitPayment: 'HIDDEN' },
        rules: { threeWordName: true },
      },
    }).expect(200);
    // Gender "required" is the same switch as on the registration page.
    expect(set.body.requireGender).toBe(true);
    expect(set.body.addMemberLayout.fields).toMatchObject({ phone: 'OPTIONAL', email: 'REQUIRED', inviteCode: 'OPTIONAL', gender: 'REQUIRED', notes: 'HIDDEN', birthDate: 'OPTIONAL' });
    const opts = await as(tok.rec).get(`/enrollments/options?branchId=${ids.b1}`).expect(200);
    expect(opts.body.settings.addMemberLayout.buttons).toMatchObject({ discount: 'HIDDEN', splitPayment: 'HIDDEN', installment: 'SHOWN' });

    // A two-word name without the required email: rules a receptionist cannot pass; the owner passes them with a reason.
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: member() }, idem()).expect(403);
    const passed = await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: member(), overrideReason: 'يكمل البريد لاحقاً' }, idem()).expect(201);
    expect(passed.body.overridden).toEqual(expect.arrayContaining(['EMAIL_REQUIRED', 'THREE_WORD_NAME']));

    // Saved without a phone, with an email kept in lower case.
    const noPhone = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: { fullName: 'أحمد محمد علي', gender: 'MALE', email: 'Ahmed@Example.com' } }, idem()).expect(201);
    expect(noPhone.body.member.phone).toBeNull();
    const detail = await as(tok.owner).get(`/members/${noPhone.body.member.id}`).expect(200);
    expect(detail.body).toMatchObject({ phone: null, email: 'ahmed@example.com' });
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: { fullName: 'أحمد محمد علي', gender: 'MALE', email: 'not-an-email' } }, idem()).expect(400);

    // Hidden money buttons are refused on the server too.
    const named = (extra: object = {}) => ({ fullName: 'سارة أحمد علي', gender: 'FEMALE', email: 'sara@example.com', phone: nextPhone(), ...extra });
    const sale = (extra: object = {}) => ({ planId: ids.gym, paymentMode: 'FULL', payments: [{ method: 'CASH', amount: '15000.00' }], ...extra });
    await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: named(), subscription: sale({ discountAmount: '1000.00', payments: [{ method: 'CASH', amount: '14000.00' }] }) }, idem()).expect(400);
    await as(tok.owner).post('/enrollments', { branchId: ids.b1, member: named(), subscription: sale({ payments: [{ method: 'CASH', amount: '10000.00' }, { method: 'CARD', amount: '5000.00' }] }) }, idem()).expect(400);

    // The invite code on the form links the friend to the inviter, even with another phone than the lead's.
    const invitePlan = await as(tok.owner).post('/plans', { name: 'جيم بدعوة', durationDays: 30, price: '15000.00', access: 'HOME_BRANCH', typeId: ids.gymType, guestPasses: 1 }).expect(201);
    const inviter = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: named(), subscription: sale({ planId: invitePlan.body.id }) }, idem()).expect(201);
    const inviterSub = await prisma.subscription.findFirstOrThrow({ where: { memberId: inviter.body.member.id } });
    const lead = await as(tok.rec).post('/leads', { branchId: ids.b1, fullName: 'صديق بالكود', phone: nextPhone(), source: 'دعوة صديق', referredByMemberId: inviter.body.member.id }).expect(201);
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: named({ inviteCode: 'INV-AAAAAAAA' }) }, idem()).expect(400);
    const friend = await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: named({ inviteCode: lead.body.inviteCode }), subscription: sale() }, idem()).expect(201);
    const closed = await prisma.lead.findUniqueOrThrow({ where: { id: lead.body.id } });
    expect(closed).toMatchObject({ status: 'CONVERTED', convertedMemberId: friend.body.member.id, rewardDays: 5, rewardSubscriptionId: inviterSub.id });
    const converted = await prisma.auditLog.findFirstOrThrow({ where: { action: 'LEAD_CONVERTED', entityId: lead.body.id } });
    expect(converted.data).toMatchObject({ memberId: friend.body.member.id, matchedByInviteCode: true });
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: named({ inviteCode: lead.body.inviteCode }) }, idem()).expect(400);

    // Back to the default: the phone is needed again, and gender is optional again.
    const reset = await as(tok.owner).put('/subscription-settings', { addMemberLayout: {} }).expect(200);
    expect(reset.body.addMemberLayout.fields).toMatchObject({ phone: 'REQUIRED', email: 'HIDDEN', gender: 'OPTIONAL', notes: 'OPTIONAL' });
    expect(reset.body.requireGender).toBe(false);
    await as(tok.rec).post('/enrollments', { branchId: ids.b1, member: { fullName: 'بلا هاتف' } }, idem()).expect(400);
  });
});
