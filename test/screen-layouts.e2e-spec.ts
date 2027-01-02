import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// UI-KIT-02: screen layouts. Everyone reads them; a change needs the screen's own settings permission
// organization-wide; the leads screen's service enforces what the club made required.
describe('screen layouts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  let branchId = '';
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    tok.owner = (await staffWithToken(app, prisma, '+249900008301', [{ role: 'OWNER' }])).token;
    branchId = (await as(tok.owner).post('/branches', { code: 'SL1', name: 'Layouts 1' }).expect(201)).body.id;
    tok.manager = (await staffWithToken(app, prisma, '+249900008302', [{ role: 'BRANCH_MANAGER', branchId }])).token;
    tok.receptionist = (await staffWithToken(app, prisma, '+249900008303', [{ role: 'RECEPTIONIST', branchId }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts every screen at its defaults and tells each reader whether they may change it', async () => {
    const asOwner = (await as(tok.owner).get('/screen-layouts').expect(200)).body;
    expect(asOwner.map((layout: { screen: string }) => layout.screen)).toEqual(['leads', 'members', 'staff', 'reception', 'pos', 'invoices', 'dashboard', 'reportLists', 'trainers', 'inventory', 'people', 'fitness', 'feedback', 'tasks', 'shiftRequests', 'targets', 'reviews', 'staffPoints', 'whatsappInbox', 'accounting', 'bank', 'assets', 'budgets', 'offers', 'guides', 'trainerTargets', 'salesTeam', 'followUp', 'commissions', 'advances', 'payExtras']);
    expect(asOwner[0]).toEqual({
      screen: 'leads',
      fields: { source: 'OPTIONAL', nextFollowUpAt: 'OPTIONAL', assignedTo: 'OPTIONAL' },
      buttons: { followUp: 'SHOWN', convert: 'SHOWN', markLost: 'SHOWN', importLeads: 'SHOWN', assign: 'SHOWN' },
      columns: { board: 'SHOWN', calendar: 'SHOWN', funnel: 'SHOWN', source: 'SHOWN', followDate: 'SHOWN', invite: 'SHOWN', assignedTo: 'SHOWN', staffReport: 'SHOWN' },
      canManage: true,
    });
    // SET-LAYOUT-02: the staff directory's layout belongs to the staff-screens settings holder.
    expect(asOwner[2]).toEqual({
      screen: 'staff',
      fields: {},
      buttons: { addToHr: 'SHOWN', resetPassword: 'SHOWN', toggleStatus: 'SHOWN' },
      columns: { staffType: 'SHOWN', jobAndTeams: 'SHOWN', status: 'SHOWN', joined: 'SHOWN' },
      canManage: true,
    });
    // SET-LAYOUT-04: reception, point of sale and invoices start with everything shown.
    expect(asOwner[3]).toEqual({
      screen: 'reception',
      fields: {},
      buttons: {},
      columns: { subscription: 'SHOWN', balance: 'SHOWN', reason: 'SHOWN' },
      canManage: true,
    });
    expect(asOwner[4]).toMatchObject({ screen: 'pos', buttons: { hold: 'SHOWN', clear: 'SHOWN', orders: 'SHOWN' }, columns: { customer: 'SHOWN', discount: 'SHOWN' } });
    expect(asOwner[5]).toMatchObject({ screen: 'invoices', buttons: { print: 'SHOWN' }, columns: { member: 'SHOWN', date: 'SHOWN', outstanding: 'SHOWN', currency: 'SHOWN' } });
    // DASH-LOOK-01: the dashboard's parts start shown.
    expect(asOwner[6]).toEqual({
      screen: 'dashboard',
      fields: {},
      buttons: { addMember: 'SHOWN', newSubscription: 'SHOWN', checkIn: 'SHOWN', payment: 'SHOWN' },
      columns: { revenueGlance: 'SHOWN', cardNumbers: 'SHOWN', alertsPanel: 'SHOWN', brightColours: 'SHOWN' },
      canManage: true,
    });
    const asReception = (await as(tok.receptionist).get('/screen-layouts').expect(200)).body;
    expect(asReception[0].canManage).toBe(false);
    expect(asReception[3].canManage).toBe(false);
  });

  it('keeps the reception, point of sale and invoice layouts with their own settings holders', async () => {
    await as(tok.manager).put('/screen-layouts/reception', { columns: { balance: 'HIDDEN' } }).expect(403);
    await as(tok.receptionist).put('/screen-layouts/pos', { buttons: { hold: 'HIDDEN' } }).expect(403);
    await as(tok.owner).put('/screen-layouts/invoices', { columns: { outstanding: 'SOMETIMES' } }).expect(400);
    const reception = (await as(tok.owner).put('/screen-layouts/reception', { columns: { balance: 'HIDDEN' } }).expect(200)).body;
    expect(reception.columns).toEqual({ subscription: 'SHOWN', balance: 'HIDDEN', reason: 'SHOWN' });
    const pos = (await as(tok.owner).put('/screen-layouts/pos', { columns: { discount: 'HIDDEN' } }).expect(200)).body;
    expect(pos.columns).toEqual({ customer: 'SHOWN', discount: 'HIDDEN' });
    await as(tok.owner).put('/screen-layouts/reception', { columns: { balance: 'SHOWN' } }).expect(200);
    await as(tok.owner).put('/screen-layouts/pos', { columns: { discount: 'SHOWN' } }).expect(200);
  });

  it('lets only an organization-wide settings holder change a layout, and checks every key', async () => {
    await as(tok.manager).put('/screen-layouts/leads', { buttons: { convert: 'HIDDEN' } }).expect(403);
    await as(tok.receptionist).put('/screen-layouts/leads', { buttons: { convert: 'HIDDEN' } }).expect(403);
    await as(tok.owner).put('/screen-layouts/nowhere', { buttons: { convert: 'HIDDEN' } }).expect(404);
    const bad = await as(tok.owner).put('/screen-layouts/leads', { fields: { source: 'SOMETIMES', phone: 'HIDDEN' } }).expect(400);
    expect(bad.body.message).toEqual(expect.arrayContaining([
      'fields.source must be one of HIDDEN, OPTIONAL, REQUIRED',
      'fields.phone is not on this screen',
    ]));

    const saved = (await as(tok.owner).put('/screen-layouts/leads', { buttons: { convert: 'HIDDEN' }, columns: { source: 'HIDDEN' } }).expect(200)).body;
    expect(saved).toMatchObject({ buttons: { convert: 'HIDDEN', followUp: 'SHOWN' }, columns: { source: 'HIDDEN', followDate: 'SHOWN' }, canManage: true });
    const again = (await as(tok.receptionist).get('/screen-layouts').expect(200)).body;
    expect(again[0].buttons.convert).toBe('HIDDEN');

    const audit = await prisma.auditLog.findFirst({ where: { action: 'SCREEN_LAYOUT_UPDATED', entityId: 'leads' } });
    expect(audit?.data).toMatchObject({ changed: { 'buttons.convert': { from: 'SHOWN', to: 'HIDDEN' }, 'columns.source': { from: 'SHOWN', to: 'HIDDEN' } } });
  });

  it('makes the leads form fill a field the club made required', async () => {
    await as(tok.owner).put('/screen-layouts/leads', { fields: { source: 'REQUIRED' } }).expect(200);
    const refused = await as(tok.receptionist).post('/leads', { branchId, fullName: 'Sara Ali', phone: '+249912000301' }).expect(400);
    expect(refused.body.message).toEqual(['source is required on the leads screen']);
    await as(tok.receptionist).post('/leads', { branchId, fullName: 'Sara Ali', phone: '+249912000301', source: 'Walk-in' }).expect(201);
    await as(tok.owner).put('/screen-layouts/leads', { fields: { source: 'OPTIONAL' } }).expect(200);
    await as(tok.receptionist).post('/leads', { branchId, fullName: 'Omar Ali', phone: '+249912000302' }).expect(201);
  });

  it('falls back to the default for anything a stored row should not hold', async () => {
    await prisma.screenLayout.update({ where: { screenKey: 'leads' }, data: { layout: { fields: { source: 'NEVER' }, buttons: 'x', extra: true } } });
    const read = (await as(tok.owner).get('/screen-layouts').expect(200)).body;
    expect(read[0]).toMatchObject({ fields: { source: 'OPTIONAL', nextFollowUpAt: 'OPTIONAL' }, buttons: { convert: 'SHOWN' } });
  });
});
