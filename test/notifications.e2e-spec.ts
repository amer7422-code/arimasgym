import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, localMidnightUtc, todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// Notification centre (owner choice 2026-12-17): the bell lists alerts computed from live data, each only for
// the branches where the reader holds the permission that alert needs, and remembers what each reader read.
describe('notification centre (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const TZ = 'Africa/Khartoum';
  let today: string;
  const http = () => request(app.getHttpServer());
  const list = (token: string) => http().get('/notifications').set('Authorization', `Bearer ${token}`);
  const read = (token: string, keys: string[]) => http().post('/notifications/read').set('Authorization', `Bearer ${token}`).send({ keys });
  const readAll = (token: string) => http().post('/notifications/read-all').set('Authorization', `Bearer ${token}`);
  type Item = { key: string; kind: string; branchId: string; branchName: string; count: number; day: string; withinDays?: number; read: boolean };
  const byKind = (items: Item[], kind: string, branchId: string) => items.find((i) => i.kind === kind && i.branchId === branchId);

  let phoneSeq = 0;
  const member = async (branchId: string) => prisma.member.create({
    data: { homeBranchId: branchId, fullName: `Member ${phoneSeq}`, phone: `+2499110${String(phoneSeq++).padStart(5, '0')}` },
  });
  const subscription = async (memberId: string, branchId: string, start: string, end: string, status: 'ACTIVE' | 'CANCELLED' = 'ACTIVE') =>
    prisma.subscription.create({
      data: {
        memberId, planId: ids.plan as string, soldAtBranchId: branchId, startDate: toDbDate(start), endDate: toDbDate(end),
        listPrice: '1000.00', price: '1000.00', currency: 'SDG', access: 'ALL_BRANCHES', maxFreezeDays: 0, status,
      },
    });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    today = todayIn(TZ);
    const owner = await staffWithToken(app, prisma, '+249900000801', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.a = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'NTA', name: 'Alpha' }).expect(201)).body.id;
    ids.b = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'NTB', name: 'Beta' }).expect(201)).body.id;
    tok.receptionistA = (await staffWithToken(app, prisma, '+249900000802', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    tok.accountantB = (await staffWithToken(app, prisma, '+249900000803', [{ role: 'ACCOUNTANT', branchId: ids.b }])).token;
    tok.trainerA = (await staffWithToken(app, prisma, '+249900000804', [{ role: 'TRAINER', branchId: ids.a }])).token;
    ids.plan = (await prisma.plan.create({ data: { name: 'Monthly', durationDays: 30, price: '1000.00' } })).id;

    // Alpha: two subscriptions end within the window, one of them renewed; one ended yesterday; one ended
    // long ago; one cancelled; one ends after the window.
    const m1 = await member(ids.a);
    await subscription(m1.id, ids.a, addDays(today, -27), addDays(today, 3));
    const m2 = await member(ids.a);
    await subscription(m2.id, ids.a, addDays(today, -25), addDays(today, 5));
    await subscription(m2.id, ids.a, addDays(today, 6), addDays(today, 36)); // renewal
    const m3 = await member(ids.a);
    await subscription(m3.id, ids.a, addDays(today, -31), addDays(today, -1));
    const m4 = await member(ids.a);
    await subscription(m4.id, ids.a, addDays(today, -60), addDays(today, -30));
    const m5 = await member(ids.a);
    await subscription(m5.id, ids.a, addDays(today, -20), addDays(today, 2), 'CANCELLED');
    const m6 = await member(ids.a);
    await subscription(m6.id, ids.a, addDays(today, -1), addDays(today, 29));

    // Alpha leads: one due yesterday, one due later today, one due tomorrow, one lost.
    const lead = (fullName: string, at: Date, status: 'NEW' | 'LOST' = 'NEW') =>
      prisma.lead.create({ data: { branchId: ids.a as string, fullName, phone: `+2499120${String(phoneSeq++).padStart(5, '0')}`, status, nextFollowUpAt: at } });
    const midnight = localMidnightUtc(today, TZ);
    await lead('Overdue', new Date(midnight.getTime() - 3_600_000));
    await lead('Later today', new Date(midnight.getTime() + 20 * 3_600_000));
    await lead('Tomorrow', new Date(localMidnightUtc(addDays(today, 1), TZ).getTime() + 3_600_000));
    await lead('Lost', new Date(midnight.getTime() - 3_600_000), 'LOST');

    // A branch has one open drawer at most. Beta's was opened yesterday and is still open; Alpha's was opened today.
    await prisma.cashSession.create({ data: { branchId: ids.b as string, openingFloat: '0', openedById: ids.owner as string, openedAt: new Date(midnight.getTime() - 3_600_000), openMarker: 'OPEN' } });
    await prisma.cashSession.create({ data: { branchId: ids.a as string, openingFloat: '0', openedById: ids.owner as string, openedAt: new Date(midnight.getTime() + 60_000), openMarker: 'OPEN' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the owner every alert of every branch, with counts and no personal details', async () => {
    const res = await list(tok.owner).expect(200);
    const items = res.body.items as Item[];
    expect(byKind(items, 'subscriptions.expiring', ids.a as string)).toMatchObject({ count: 1, branchName: 'Alpha', day: today, withinDays: 7, read: false });
    expect(byKind(items, 'subscriptions.ended', ids.a as string)).toMatchObject({ count: 1, withinDays: 3 });
    expect(byKind(items, 'leads.follow_up_due', ids.a as string)).toMatchObject({ count: 2 });
    expect(byKind(items, 'cash.session_left_open', ids.b as string)).toMatchObject({ count: 1, branchName: 'Beta' });
    expect(items.filter((i) => i.branchId === ids.b && i.kind !== 'cash.session_left_open')).toEqual([]);
    // Alpha's drawer was opened today, so it is not an alert.
    expect(byKind(items, 'cash.session_left_open', ids.a as string)).toBeUndefined();
    expect(res.body.unreadCount).toBe(4);
    expect(byKind(items, 'leads.follow_up_due', ids.a as string)?.key).toBe(`leads.follow_up_due:${ids.a}:${today}`);
    expect(JSON.stringify(res.body)).not.toMatch(/Member \d|Overdue|\+249/);
  });

  it('keeps each reader to the branches and alerts their permissions allow', async () => {
    const reception = (await list(tok.receptionistA).expect(200)).body.items as Item[];
    expect(reception.map((i) => i.kind).sort()).toEqual(['leads.follow_up_due', 'subscriptions.ended', 'subscriptions.expiring']);
    expect(reception.every((i) => i.branchId === ids.a)).toBe(true);
    const accountant = (await list(tok.accountantB).expect(200)).body.items as Item[];
    expect(accountant.map((i) => i.kind)).toEqual(['cash.session_left_open']);
    expect((await list(tok.trainerA).expect(200)).body).toEqual({ items: [], unreadCount: 0 });
    await http().get('/notifications').expect(401);
  });

  it('marks alerts read for one reader only, and ignores keys the reader cannot see', async () => {
    const leadsKey = `leads.follow_up_due:${ids.a}:${today}`;
    const cashKey = `cash.session_left_open:${ids.b}:${today}`;
    const after = await read(tok.receptionistA, [leadsKey, cashKey]).expect(200);
    expect(byKind(after.body.items, 'leads.follow_up_due', ids.a as string)?.read).toBe(true);
    expect(after.body.unreadCount).toBe(2);
    // The cash key is outside the receptionist's alerts, so nothing was stored for it.
    expect(await prisma.staffNotificationRead.count({ where: { itemKey: cashKey } })).toBe(0);
    // The owner's own state is untouched.
    expect((await list(tok.owner).expect(200)).body.unreadCount).toBe(4);
    // Marking it again is harmless.
    await read(tok.receptionistA, [leadsKey]).expect(200);
  });

  it('refuses malformed keys and empty lists', async () => {
    await read(tok.owner, ['not-a-key']).expect(400);
    await read(tok.owner, [`leads.follow_up_due:${ids.a}:${today}' OR 1=1`]).expect(400);
    await read(tok.owner, []).expect(400);
  });

  it('marks every current alert read at once, and a new day brings the alert back unread', async () => {
    const all = await readAll(tok.owner).expect(200);
    expect(all.body.unreadCount).toBe(0);
    expect((all.body.items as Item[]).every((i) => i.read)).toBe(true);
    // A read of yesterday's alert does not cover today's: the key names the day.
    await prisma.staffNotificationRead.deleteMany({ where: { userId: ids.owner } });
    await prisma.staffNotificationRead.create({ data: { userId: ids.owner as string, itemKey: `leads.follow_up_due:${ids.a}:${addDays(today, -1)}` } });
    expect((await list(tok.owner).expect(200)).body.unreadCount).toBe(4);
  });

  it('stops an alert once the cause is dealt with', async () => {
    // Close Beta's drawer the way the cash screen does.
    const drawer = await prisma.cashSession.findFirstOrThrow({ where: { branchId: ids.b as string, closedAt: null } });
    await http().post(`/cash-sessions/${drawer.id}/close`).set('Authorization', `Bearer ${tok.owner}`).send({ countedCash: '0.00' }).expect(200);
    const items = (await list(tok.owner).expect(200)).body.items as Item[];
    expect(byKind(items, 'cash.session_left_open', ids.b as string)).toBeUndefined();
  });
});
