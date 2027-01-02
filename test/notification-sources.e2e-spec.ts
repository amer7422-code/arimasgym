import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { localMidnightUtc, todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// NOTIF-HUB-01 (owner request 2026-12-17): the bell is linked to the rest of the app. Member follow-ups, low stock and
// failed WhatsApp messages raise alerts, each only where the reader can open the screen behind it and receives its kind.
describe('notification centre linked to the app (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const TZ = 'Africa/Khartoum';
  let today: string;
  const http = () => request(app.getHttpServer());
  const list = (token: string) => http().get('/notifications').set('Authorization', `Bearer ${token}`);
  type Item = { key: string; kind: string; category: string; branchId: string | null; count?: number; outCount?: number; read: boolean };
  const kinds = (items: Item[]) => items.map((i) => i.kind);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    today = todayIn(TZ);
    const owner = await staffWithToken(app, prisma, '+249900000901', [{ role: 'OWNER' }]);
    tok.owner = owner.token;
    ids.owner = owner.userId;
    ids.a = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'NHA', name: 'Alpha' }).expect(201)).body.id;
    ids.b = (await http().post('/branches').set('Authorization', `Bearer ${tok.owner}`).send({ code: 'NHB', name: 'Beta' }).expect(201)).body.id;
    const receptionist = await staffWithToken(app, prisma, '+249900000902', [{ role: 'RECEPTIONIST', branchId: ids.a }]);
    tok.receptionistA = receptionist.token;
    ids.receptionistA = receptionist.userId;
    tok.accountantB = (await staffWithToken(app, prisma, '+249900000903', [{ role: 'ACCOUNTANT', branchId: ids.b }])).token;
    tok.trainerA = (await staffWithToken(app, prisma, '+249900000904', [{ role: 'TRAINER', branchId: ids.a }])).token;

    // Alpha: one member follow-up overdue, one due tomorrow, one done.
    const midnight = localMidnightUtc(today, TZ);
    const member = await prisma.member.create({ data: { homeBranchId: ids.a as string, fullName: 'Hana', phone: '+249913000001' } });
    const followUp = (dueAt: Date, status: 'OPEN' | 'DONE' = 'OPEN') => prisma.memberFollowUp.create({
      data: { memberId: member.id, branchId: ids.a as string, dueAt, channel: 'CALL', status, doneAt: status === 'DONE' ? new Date() : null, createdById: ids.owner as string },
    });
    ids.overdueAt = new Date(midnight.getTime() - 3_600_000).toISOString();
    await followUp(new Date(ids.overdueAt));
    await followUp(new Date(midnight.getTime() + 30 * 3_600_000));
    await followUp(new Date(midnight.getTime() - 7_200_000), 'DONE');

    // Beta: one product out of stock, one under its level, one fine. Alpha: nothing low.
    const unit = await prisma.productUnit.findFirstOrThrow({ where: { isSystem: true } });
    const product = async (branchId: string, name: string, quantity: string, lowStockThreshold: string | null) => {
      const p = await prisma.product.create({ data: { branchId, name, price: '10.00', currency: 'SDG', baseUnitId: unit.id } });
      await prisma.productStock.create({ data: { productId: p.id, branchId, quantity, lowStockThreshold } });
    };
    await product(ids.b as string, 'Water', '0', '5');
    await product(ids.b as string, 'Protein bar', '3', '5');
    await product(ids.b as string, 'Towel', '40', '5');
    await product(ids.a as string, 'Gloves', '12', '2');

    // WhatsApp: one message failed an hour ago, one two days ago, one sent.
    const message = (status: 'FAILED' | 'SENT', updatedAt: Date) => prisma.whatsappMessage.create({
      data: { toPhone: '+249913000002', consentKind: 'SERVICE', source: 'MANUAL', body: 'Hello', status, sentAt: status === 'SENT' ? updatedAt : null, updatedAt },
    });
    ids.failedAt = new Date(Date.now() - 3_600_000).toISOString();
    await message('FAILED', new Date(ids.failedAt));
    await message('FAILED', new Date(Date.now() - 48 * 3_600_000));
    await message('SENT', new Date());
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the owner the new alerts beside the others, with counts only', async () => {
    const body = (await list(tok.owner).expect(200)).body;
    const items = body.items as Item[];
    expect(kinds(items)).toEqual(['whatsapp.messages_failed', 'members.follow_up_due', 'stock.low']);
    const [failed, followUps, stock] = items;
    expect(failed).toMatchObject({ category: 'messages', branchId: null, count: 1 });
    expect(failed?.key).toBe(`whatsapp.messages_failed:${Date.parse(ids.failedAt as string)}`);
    expect(followUps).toMatchObject({ key: `members.follow_up_due:${ids.a}:${today}`, category: 'messages', count: 1 });
    expect(stock).toMatchObject({ key: `stock.low:${ids.b}:${today}`, category: 'store', count: 2, outCount: 1 });
    expect(body.receiving).toEqual(['subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting', 'advances', 'overtime', 'inbox']);
    expect(JSON.stringify(body)).not.toMatch(/Hana|\+249|Water|Protein/);
  });

  it('keeps each reader to the branches and screens they can open', async () => {
    // Reception in Alpha sees Alpha's follow-ups; Alpha has no low stock; WhatsApp messages are club-wide.
    expect(kinds((await list(tok.receptionistA).expect(200)).body.items as Item[])).toEqual(['members.follow_up_due']);
    // The accountant in Beta can open stock but not follow-ups.
    const accountant = (await list(tok.accountantB).expect(200)).body;
    expect(kinds(accountant.items as Item[])).toEqual(['stock.low']);
    expect(accountant.receiving).toEqual(['cash', 'stock', 'tasks', 'shifts', 'reviews', 'advances', 'overtime']);
    expect((await list(tok.trainerA).expect(200)).body).toEqual({ items: [], unreadCount: 0, truncated: false, receiving: ['feedback', 'tasks', 'shifts', 'targets', 'reviews', 'advances', 'overtime'] });
  });

  it('follows the new switches in Roles and the employee exceptions', async () => {
    await prisma.rolePermissionSetting.create({ data: { role: 'RECEPTIONIST', permission: 'notify.followups', granted: false, updatedById: ids.owner as string } });
    expect((await list(tok.receptionistA).expect(200)).body.items).toEqual([]);
    const prefs = await http().put(`/staff/${ids.receptionistA}/notification-preferences`).set('Authorization', `Bearer ${tok.owner}`)
      .send({ preferences: [{ kind: 'followups', mode: 'ON' }, { kind: 'stock', mode: 'OFF' }] }).expect(200);
    const items = prefs.body.items as { kind: string; mode: string; receives: boolean }[];
    expect(items.map((i) => i.kind)).toEqual(['subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting', 'advances', 'overtime', 'inbox']);
    expect(items.find((i) => i.kind === 'followups')).toMatchObject({ mode: 'ON', receives: true });
    expect(items.find((i) => i.kind === 'stock')).toMatchObject({ mode: 'OFF', receives: false });
    expect(kinds((await list(tok.receptionistA).expect(200)).body.items as Item[])).toEqual(['members.follow_up_due']);
    await http().put(`/staff/${ids.receptionistA}/notification-preferences`).set('Authorization', `Bearer ${tok.owner}`)
      .send({ preferences: [{ kind: 'followups', mode: 'ROLE' }, { kind: 'stock', mode: 'ROLE' }] }).expect(200);
    await prisma.rolePermissionSetting.deleteMany({ where: { permission: 'notify.followups' } });
  });

  it('marks the new cards read and drops them once their cause is dealt with', async () => {
    const keys = ((await list(tok.owner).expect(200)).body.items as Item[]).map((i) => i.key);
    const after = await http().post('/notifications/read').set('Authorization', `Bearer ${tok.owner}`).send({ keys }).expect(200);
    expect(after.body.unreadCount).toBe(0);
    await prisma.memberFollowUp.updateMany({ where: { branchId: ids.a as string, status: 'OPEN' }, data: { status: 'DONE', doneAt: new Date() } });
    await prisma.productStock.updateMany({ where: { branchId: ids.b as string }, data: { quantity: '100' } });
    expect(kinds((await list(tok.owner).expect(200)).body.items as Item[])).toEqual(['whatsapp.messages_failed']);
  });
});
