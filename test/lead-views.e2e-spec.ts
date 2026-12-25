import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, todayIn } from '../src/common/dates';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// LEADS-01: the leads by stage, by follow-up day and in numbers, and leads from a file.
describe('lead views (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let today = '';

  const as = (token: string) => ({
    get: (url: string) => request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object) => request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object) => request(app.getHttpServer()).put(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => request(app.getHttpServer()).patch(url).set('Authorization', `Bearer ${token}`).send(body),
  });
  const view = async (name: string, query = '') => (await as(tok.reception!).get(`/leads/${name}?branchId=${ids.a}${query}`).expect(200)).body;
  const newLead = async (fullName: string, phone: string, extra: object = {}) =>
    (await as(tok.reception!).post('/leads', { branchId: ids.a, fullName, phone, ...extra }).expect(201)).body.id as string;
  const importFile = (token: string, rows: string[], dryRun = false, branchId = ids.a) =>
    as(token).post('/leads/import', { branchId, dryRun, csv: ['full_name,phone,source,next_follow_up,notes', ...rows].join('\n') });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249974000001', [{ role: 'OWNER' }])).token;
    ids.a = (await as(tok.owner).post('/branches', { code: 'LVA', name: 'فرع أ' }).expect(201)).body.id;
    ids.b = (await as(tok.owner).post('/branches', { code: 'LVB', name: 'فرع ب' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249974000002', [{ role: 'BRANCH_MANAGER', branchId: ids.a }])).token;
    tok.reception = (await staffWithToken(app, prisma, '+249974000003', [{ role: 'RECEPTIONIST', branchId: ids.a }])).token;
    tok.accountant = (await staffWithToken(app, prisma, '+249974000004', [{ role: 'ACCOUNTANT', branchId: ids.a }])).token;
    today = todayIn((await prisma.branch.findUniqueOrThrow({ where: { id: ids.a } })).timezone);
  });

  afterAll(async () => {
    await app.close();
  });

  it('opens with lead.manage in the branch, and the import also needs import.run', async () => {
    for (const [name, query] of [['board', ''], ['calendar', `&month=${today.slice(0, 7)}`], ['funnel', `&from=${today}&to=${today}`], ['sources', '']]) {
      await as(tok.accountant!).get(`/leads/${name}?branchId=${ids.a}${query}`).expect(403);
      await as(tok.reception!).get(`/leads/${name}?branchId=${ids.b}${query}`).expect(403);
    }
    await importFile(tok.reception!, ['علي حسن,+249913000001,,,']).expect(403);
    await as(tok.reception!).get(`/leads/calendar?branchId=${ids.a}&month=2026-13`).expect(400);
    await as(tok.reception!).get(`/leads/funnel?branchId=${ids.a}&from=${today}&to=${addDays(today, -1)}`).expect(400);
    await as(tok.reception!).get(`/leads/funnel?branchId=${ids.a}&from=${addDays(today, -400)}&to=${today}`).expect(400);
  });

  it('shows each stage with its leads, and a lead moves between them', async () => {
    const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    ids.first = await newLead('منى علي', '+249913000101', { source: 'إنستغرام', nextFollowUpAt: at(2) });
    ids.second = await newLead('هدى حسن', '+249913000102', { source: 'إنستغرام ', nextFollowUpAt: at(1) });
    ids.third = await newLead('سامي عمر', '+249913000103');
    const board = await view('board');
    expect(board.stages.map((stage: { status: string; count: number }) => [stage.status, stage.count])).toEqual([['NEW', 3], ['CONTACTED', 0], ['TRIAL', 0], ['CONVERTED', 0], ['LOST', 0]]);
    expect(board.stages[0].items.map((lead: { id: string }) => lead.id)).toEqual([ids.second, ids.first, ids.third]);

    await as(tok.reception!).patch(`/leads/${ids.second}`, { status: 'TRIAL' }).expect(200);
    await as(tok.reception!).patch(`/leads/${ids.third}`, { status: 'LOST' }).expect(200);
    const moved = await view('board');
    expect(moved.stages.map((stage: { count: number }) => stage.count)).toEqual([1, 0, 1, 0, 1]);
    const found = (await as(tok.reception!).get(`/leads?branchId=${ids.a}&search=${encodeURIComponent('هدى')}`).expect(200)).body;
    expect(found.items.map((lead: { id: string }) => lead.id)).toEqual([ids.second]);
    expect((await as(tok.reception!).get(`/leads?branchId=${ids.a}&search=000101`).expect(200)).body.total).toBe(1);
  });

  it("puts open follow-ups on their day in the branch, and counts the late ones and those with no date", async () => {
    // 22:30 UTC is already the next day in the branch.
    await prisma.lead.update({ where: { id: ids.first }, data: { nextFollowUpAt: new Date('2027-03-10T22:30:00.000Z') } });
    await prisma.lead.update({ where: { id: ids.second }, data: { nextFollowUpAt: new Date(Date.now() - 3 * 86_400_000) } });
    const march = await view('calendar', '&month=2027-03');
    expect(march).toMatchObject({ month: '2027-03', today, overdue: 1, undated: 0, truncated: false });
    expect(march.items).toHaveLength(1);
    expect(march.items[0]).toMatchObject({ id: ids.first, day: '2027-03-11' });
    expect((await view('calendar', '&month=2027-04')).items).toEqual([]);
  });

  it('counts what became of the leads of a period, and by source', async () => {
    await as(tok.manager!).post(`/leads/${ids.second}/convert`, {}).expect(201);
    const report = await view('funnel', `&from=${today}&to=${today}`);
    expect(report).toMatchObject({ total: 3, contacted: 2 });
    expect(report.stages).toEqual([
      { status: 'NEW', count: 1 }, { status: 'CONTACTED', count: 0 }, { status: 'TRIAL', count: 0 }, { status: 'CONVERTED', count: 1 }, { status: 'LOST', count: 1 },
    ]);
    expect(report.sources).toEqual([
      { source: 'إنستغرام', total: 2, converted: 1, lost: 0 },
      { source: null, total: 1, converted: 0, lost: 1 },
    ]);
    expect((await view('funnel', `&from=${addDays(today, -9)}&to=${addDays(today, -8)}`)).total).toBe(0);
    expect((await view('sources')).sources).toContain('إنستغرام');
  });

  it('saves a file of leads only when every row is right', async () => {
    const bad = (await importFile(tok.manager!, [
      'ع,0912,,,', // name and phone
      'هدى حسن,+249913000102,,,', // now a member
      'منى علي,+249913000101,,2027-02-30,', // an open lead, and no such day
      'سامي عمر,+249913000103,,,', // a lost lead may come back
      'سامي عمر,+249913000103,,,', // twice in the file
    ]).expect(200)).body;
    expect(bad).toMatchObject({ ok: false, imported: 0 });
    expect(bad.errors.map((error: { row: number; field: string }) => `${error.row} ${error.field}`)).toEqual(['1 full_name', '1 phone', '2 phone', '3 phone', '3 next_follow_up', '5 phone']);
    await as(tok.manager!).post('/leads/import', { branchId: ids.a, dryRun: true, csv: 'name,phone\nx,y' }).expect(400);

    const good = ['سامي عمر,+249913000103,معرض,2027-05-01,"يسأل عن العائلة, والمسبح"', 'ليلى آدم,+249913000104,,,'];
    const before = await prisma.lead.count();
    expect((await importFile(tok.manager!, good, true).expect(200)).body).toMatchObject({ ok: true, imported: 0, summary: { rows: 2, withFollowUp: 1 } });
    expect(await prisma.lead.count()).toBe(before);
    expect((await importFile(tok.manager!, good).expect(200)).body).toMatchObject({ ok: true, imported: 2, errors: [] });
    expect(await prisma.lead.count()).toBe(before + 2);
    const day = (await view('calendar', '&month=2027-05')).items;
    expect(day).toEqual([expect.objectContaining({ fullName: 'سامي عمر', source: 'معرض', notes: 'يسأل عن العائلة, والمسبح', day: '2027-05-01', status: 'NEW' })]);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'crm.lead.created', aggregateId: day[0].id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'LEADS_IMPORTED', entityId: ids.a } })).toBe(1);
    // The same file again finds its leads open.
    expect((await importFile(tok.manager!, good).expect(200)).body).toMatchObject({ ok: false, imported: 0 });
  });

  it('asks a file for what Settings made required on the leads screen', async () => {
    const layout = (await as(tok.owner!).get('/screen-layouts').expect(200)).body.find((row: { screen: string }) => row.screen === 'leads');
    await as(tok.owner!).put('/screen-layouts/leads', { fields: { ...layout.fields, source: 'REQUIRED' }, buttons: layout.buttons, columns: layout.columns }).expect(200);
    const answer = (await importFile(tok.manager!, ['نور صالح,+249913000105,,,'], true).expect(200)).body;
    expect(answer.errors).toEqual([expect.objectContaining({ row: 1, field: 'source' })]);
  });
});
