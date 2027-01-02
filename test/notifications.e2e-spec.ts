import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, localMidnightUtc, todayIn, toDbDate } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// Notification centre (owner choice and example screens, 2026-12-17): the bell lists alerts computed from live
// data, each only where the reader holds the permission of the screen it opens, and remembers what each read.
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
  const prefs = (token: string, userId: string) => http().get(`/staff/${userId}/notification-preferences`).set('Authorization', `Bearer ${token}`);
  const setPrefs = (token: string, userId: string, preferences: { kind: string; mode: string }[]) =>
    http().put(`/staff/${userId}/notification-preferences`).set('Authorization', `Bearer ${token}`).send({ preferences });
  type Pref = { kind: string; mode: string; hasScreen: boolean; fromRole: boolean; receives: boolean };
  const pref = (items: Pref[], kind: string) => items.find((i) => i.kind === kind);
  type Item = {
    key: string; kind: string; category: string; branchId: string | null; branchName: string | null; at: string; count?: number;
    memberId?: string; memberName?: string; planName?: string; staffName?: string; accountLabel?: string; read: boolean;
  };
  const kinds = (items: Item[]) => items.map((i) => i.kind);

  let phoneSeq = 0;
  const member = async (branchId: string, fullName: string) => prisma.member.create({
    data: { homeBranchId: branchId, fullName, phone: `+2499110${String(phoneSeq++).padStart(5, '0')}` },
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
    const receptionist = await staffWithToken(app, prisma, '+249900000802', [{ role: 'RECEPTIONIST', branchId: ids.a }]);
    tok.receptionistA = receptionist.token;
    ids.receptionistA = receptionist.userId;
    tok.accountantB = (await staffWithToken(app, prisma, '+249900000803', [{ role: 'ACCOUNTANT', branchId: ids.b }])).token;
    const trainer = await staffWithToken(app, prisma, '+249900000804', [{ role: 'TRAINER', branchId: ids.a }]);
    tok.trainerA = trainer.token;
    ids.trainerA = trainer.userId;
    const managerA = await staffWithToken(app, prisma, '+249900000805', [{ role: 'BRANCH_MANAGER', branchId: ids.a }]);
    tok.managerA = managerA.token;
    ids.managerA = managerA.userId;
    tok.managerB = (await staffWithToken(app, prisma, '+249900000806', [{ role: 'BRANCH_MANAGER', branchId: ids.b }])).token;
    ids.plan = (await prisma.plan.create({ data: { name: 'Monthly', durationDays: 30, price: '1000.00' } })).id;

    // Alpha: Amal ends in 3 days; Badr ends in 5 days but has renewed; Camal ended yesterday; Dina ended a month
    // ago; Ehab's subscription is cancelled; Fadi ends after the window.
    ids.amal = (await member(ids.a, 'Amal')).id;
    ids.amalSub = (await subscription(ids.amal, ids.a, addDays(today, -27), addDays(today, 3))).id;
    const badr = await member(ids.a, 'Badr');
    await subscription(badr.id, ids.a, addDays(today, -25), addDays(today, 5));
    await subscription(badr.id, ids.a, addDays(today, 6), addDays(today, 36));
    ids.camal = (await member(ids.a, 'Camal')).id;
    ids.camalSub = (await subscription(ids.camal, ids.a, addDays(today, -31), addDays(today, -1))).id;
    const dina = await member(ids.a, 'Dina');
    await subscription(dina.id, ids.a, addDays(today, -60), addDays(today, -30));
    const ehab = await member(ids.a, 'Ehab');
    await subscription(ehab.id, ids.a, addDays(today, -20), addDays(today, 2), 'CANCELLED');
    const fadi = await member(ids.a, 'Fadi');
    await subscription(fadi.id, ids.a, addDays(today, -1), addDays(today, 29));

    // Alpha leads: one due yesterday, one due later today, one due tomorrow, one lost.
    const lead = (fullName: string, at: Date, status: 'NEW' | 'LOST' = 'NEW') =>
      prisma.lead.create({ data: { branchId: ids.a as string, fullName, phone: `+2499120${String(phoneSeq++).padStart(5, '0')}`, status, nextFollowUpAt: at } });
    const midnight = localMidnightUtc(today, TZ);
    ids.overdueAt = new Date(midnight.getTime() - 3_600_000).toISOString();
    await lead('Overdue lead', new Date(ids.overdueAt));
    await lead('Later today', new Date(midnight.getTime() + 20 * 3_600_000));
    await lead('Tomorrow', new Date(localMidnightUtc(addDays(today, 1), TZ).getTime() + 3_600_000));
    await lead('Lost', new Date(midnight.getTime() - 3_600_000), 'LOST');

    // A branch has one open drawer at most. Beta's was opened yesterday and is still open; Alpha's was opened today.
    ids.drawerB = (await prisma.cashSession.create({ data: { branchId: ids.b as string, openingFloat: '0', openedById: ids.owner as string, openedAt: new Date(midnight.getTime() - 3_600_000), openMarker: 'OPEN' } })).id;
    await prisma.cashSession.create({ data: { branchId: ids.a as string, openingFloat: '0', openedById: ids.owner as string, openedAt: new Date(midnight.getTime() + 60_000), openMarker: 'OPEN' } });

    // WhatsApp: one number that was connected and dropped; one never linked.
    ids.wa = (await prisma.whatsappAccount.create({ data: { label: 'Front desk', status: 'DISCONNECTED', lastConnectedAt: new Date(midnight.getTime() - 86_400_000) } })).id;
    await prisma.whatsappAccount.create({ data: { label: 'Spare', status: 'NOT_LINKED' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the owner one card per alert, in order, with what the screens behind them show', async () => {
    const res = await list(tok.owner).expect(200);
    const items = res.body.items as Item[];
    expect(kinds(items)).toEqual(['cash.session_left_open', 'whatsapp.account_disconnected', 'leads.follow_up_due', 'subscriptions.ended', 'subscriptions.expiring']);
    const [cash, wa, leads, ended, expiring] = items;
    expect(cash).toMatchObject({ key: `cash.session_left_open:${ids.drawerB}`, category: 'team', branchName: 'Beta', staffName: 'Staff 0801', read: false });
    expect(wa).toMatchObject({ category: 'messages', accountLabel: 'Front desk', branchId: null });
    expect(wa?.key).toMatch(new RegExp(`^whatsapp\\.account_disconnected:${ids.wa}:\\d+$`));
    expect(leads).toMatchObject({ key: `leads.follow_up_due:${ids.a}:${today}`, category: 'messages', count: 2, at: ids.overdueAt });
    expect(ended).toMatchObject({ key: `subscriptions.ended:${ids.camalSub}:${addDays(today, -1)}`, category: 'subscriptions', memberId: ids.camal, memberName: 'Camal', planName: 'Monthly' });
    expect(expiring).toMatchObject({ key: `subscriptions.expiring:${ids.amalSub}:${addDays(today, 3)}`, memberName: 'Amal', branchName: 'Alpha' });
    expect(res.body).toMatchObject({ unreadCount: 5, truncated: false });
    // No phone numbers, and no names of leads (the leads card is a count).
    expect(JSON.stringify(res.body)).not.toMatch(/\+249|Overdue lead|Badr|Dina|Ehab|Fadi/);
  });

  it('keeps each reader to the branches and alerts their permissions allow', async () => {
    const reception = (await list(tok.receptionistA).expect(200)).body.items as Item[];
    expect(kinds(reception)).toEqual(['leads.follow_up_due', 'subscriptions.ended', 'subscriptions.expiring']);
    expect(reception.every((i) => i.branchId === ids.a)).toBe(true);
    // WhatsApp numbers are managed club-wide, so a branch accountant sees only the drawer of their branch.
    expect(kinds((await list(tok.accountantB).expect(200)).body.items as Item[])).toEqual(['cash.session_left_open']);
    expect((await list(tok.receptionistA).expect(200)).body.receiving).toEqual(['subscriptions', 'leads', 'cash', 'followups', 'stock', 'bookings', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'advances', 'overtime', 'inbox']);
    expect((await list(tok.trainerA).expect(200)).body).toEqual({ items: [], unreadCount: 0, truncated: false, receiving: ['feedback', 'tasks', 'shifts', 'targets', 'reviews', 'advances', 'overtime'] });
    await http().get('/notifications').expect(401);
  });

  it('marks cards read for one reader only, and ignores keys the reader cannot see', async () => {
    const expiringKey = `subscriptions.expiring:${ids.amalSub}:${addDays(today, 3)}`;
    const cashKey = `cash.session_left_open:${ids.drawerB}`;
    const after = await read(tok.receptionistA, [expiringKey, cashKey]).expect(200);
    expect((after.body.items as Item[]).find((i) => i.key === expiringKey)?.read).toBe(true);
    expect(after.body.unreadCount).toBe(2);
    expect(await prisma.staffNotificationRead.count({ where: { itemKey: cashKey } })).toBe(0);
    expect((await list(tok.owner).expect(200)).body.unreadCount).toBe(5);
    await read(tok.receptionistA, [expiringKey]).expect(200);
  });

  it('refuses malformed keys and empty lists', async () => {
    await read(tok.owner, ['not-a-key']).expect(400);
    await read(tok.owner, [`cash.session_left_open:${ids.drawerB}' OR 1=1`]).expect(400);
    await read(tok.owner, []).expect(400);
  });

  it('marks every card read at once, and the overdue follow-ups card comes back unread the next day', async () => {
    const all = await readAll(tok.owner).expect(200);
    expect(all.body.unreadCount).toBe(0);
    await prisma.staffNotificationRead.deleteMany({ where: { userId: ids.owner } });
    await prisma.staffNotificationRead.create({ data: { userId: ids.owner as string, itemKey: `leads.follow_up_due:${ids.a}:${addDays(today, -1)}` } });
    expect((await list(tok.owner).expect(200)).body.unreadCount).toBe(5);
  });

  // NOTIF-RBAC-01: the Roles group "الإشعارات والتنبيهات" and per-employee exceptions from the staff edit page.
  it('lets the role switch decide which alerts reach the bell, and an exception override it for one employee', async () => {
    await prisma.rolePermissionSetting.create({ data: { role: 'RECEPTIONIST', permission: 'notify.subscriptions', granted: false, updatedById: ids.owner as string } });
    let body = (await list(tok.receptionistA).expect(200)).body;
    expect(kinds(body.items as Item[])).toEqual(['leads.follow_up_due']);
    expect(body.receiving).toEqual(['leads', 'cash', 'followups', 'stock', 'bookings', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'advances', 'overtime', 'inbox']);

    const before = (await prefs(tok.managerA, ids.receptionistA as string).expect(200)).body.items as Pref[];
    expect(before.map((i) => i.kind)).toEqual(['subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting', 'advances', 'overtime', 'inbox']);
    expect(pref(before, 'subscriptions')).toEqual({ kind: 'subscriptions', label: 'الاشتراكات والتجديد', mode: 'ROLE', hasScreen: true, fromRole: false, clubOff: false, receives: false });
    expect(pref(before, 'whatsapp')).toEqual({ kind: 'whatsapp', label: 'أعطال واتساب', mode: 'ROLE', hasScreen: false, fromRole: false, clubOff: false, receives: false });

    // ON brings subscriptions back for this employee only; OFF takes the leads card away. ON for WhatsApp shows nothing,
    // because the employee cannot open the WhatsApp numbers screen.
    const after = (await setPrefs(tok.managerA, ids.receptionistA as string, [
      { kind: 'subscriptions', mode: 'ON' }, { kind: 'leads', mode: 'OFF' }, { kind: 'whatsapp', mode: 'ON' },
    ]).expect(200)).body.items as Pref[];
    expect(pref(after, 'subscriptions')).toMatchObject({ mode: 'ON', fromRole: false, receives: true });
    expect(pref(after, 'leads')).toMatchObject({ mode: 'OFF', fromRole: true, receives: false });
    expect(pref(after, 'whatsapp')).toMatchObject({ mode: 'ON', hasScreen: false, receives: false });
    body = (await list(tok.receptionistA).expect(200)).body;
    expect(kinds(body.items as Item[])).toEqual(['subscriptions.ended', 'subscriptions.expiring']);
    expect(body.receiving).toEqual(['subscriptions', 'cash', 'followups', 'stock', 'bookings', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'advances', 'overtime', 'inbox']);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'STAFF_NOTIFICATIONS_UPDATED', entityId: ids.receptionistA as string } });
    expect(audit?.actorUserId).toBe(ids.managerA);

    // An exception never opens a screen: a trainer switched on for subscriptions still has none of their cards.
    await setPrefs(tok.owner, ids.trainerA as string, [{ kind: 'subscriptions', mode: 'ON' }]).expect(200);
    expect((await list(tok.trainerA).expect(200)).body).toMatchObject({ items: [], receiving: ['feedback', 'tasks', 'shifts', 'targets', 'reviews', 'advances', 'overtime'] });

    // ROLE removes the exceptions; with the role switch back to its default the bell is as it was.
    await setPrefs(tok.managerA, ids.receptionistA as string, [{ kind: 'subscriptions', mode: 'ROLE' }, { kind: 'leads', mode: 'ROLE' }, { kind: 'whatsapp', mode: 'ROLE' }]).expect(200);
    await setPrefs(tok.owner, ids.trainerA as string, [{ kind: 'subscriptions', mode: 'ROLE' }]).expect(200);
    expect(await prisma.staffNotificationPreference.count()).toBe(0);
    await prisma.rolePermissionSetting.deleteMany({ where: { permission: 'notify.subscriptions' } });
    expect(kinds((await list(tok.receptionistA).expect(200)).body.items as Item[])).toEqual(['leads.follow_up_due', 'subscriptions.ended', 'subscriptions.expiring']);
  });

  it('keeps exceptions to those who may edit the employee, and checks what is sent', async () => {
    await prefs(tok.receptionistA, ids.trainerA as string).expect(403);
    await prefs(tok.managerB, ids.receptionistA as string).expect(404);
    await setPrefs(tok.managerB, ids.receptionistA as string, [{ kind: 'cash', mode: 'OFF' }]).expect(404);
    await prefs(tok.managerA, ids.managerA as string).expect(403);
    await prefs(tok.managerA, ids.owner as string).expect(404);
    await setPrefs(tok.managerA, ids.receptionistA as string, [{ kind: 'cash', mode: 'OFF' }, { kind: 'cash', mode: 'ON' }]).expect(400);
    await setPrefs(tok.managerA, ids.receptionistA as string, [{ kind: 'salaries', mode: 'ON' }]).expect(400);
    await setPrefs(tok.managerA, ids.receptionistA as string, [{ kind: 'cash', mode: 'MAYBE' }]).expect(400);
    await setPrefs(tok.managerA, ids.receptionistA as string, []).expect(400);
    expect(await prisma.staffNotificationPreference.count()).toBe(0);
  });

  it('drops a card once its cause is dealt with', async () => {
    await http().post(`/cash-sessions/${ids.drawerB}/close`).set('Authorization', `Bearer ${tok.owner}`).send({ countedCash: '0.00' }).expect(200);
    await subscription(ids.amal as string, ids.a as string, addDays(today, 4), addDays(today, 34));
    const items = (await list(tok.owner).expect(200)).body.items as Item[];
    expect(kinds(items)).toEqual(['whatsapp.account_disconnected', 'leads.follow_up_due', 'subscriptions.ended']);
  });
});
