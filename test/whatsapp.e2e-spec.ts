import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

// WA-001 phase 1: the WhatsApp template library and connection settings. Nothing is sent; the owner manages
// both by default; the settings never accept or return an access token.
describe('whatsapp templates and settings (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner = '';
  let manager = '';
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body: object = {}) => http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object = {}) => http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Authorization', `Bearer ${token}`).send(body),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    owner = (await staffWithToken(app, prisma, '+249900000801', [{ role: 'OWNER' }])).token;
    const branchId = (await as(owner).post('/branches', { code: 'WA1', name: 'WhatsApp branch' }).expect(201)).body.id as string;
    manager = (await staffWithToken(app, prisma, '+249900000802', [{ role: 'BRANCH_MANAGER', branchId }])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps templates and settings for the owner only by default', async () => {
    await as(manager).get('/whatsapp/templates').expect(403);
    await as(manager).get('/whatsapp/settings').expect(403);
    await as(manager).post('/whatsapp/templates', { name: 'x', category: 'WELCOME', body: 'Hi {name}' }).expect(403);
  });

  it('lists placeholders with the categories that may use them', async () => {
    const res = await as(owner).get('/whatsapp/templates/placeholders').expect(200);
    const parent = res.body.find((p: { key: string }) => p.key === 'parent_name');
    expect(parent).toMatchObject({ labelAr: 'ولي الأمر', categories: ['ATTENDANCE'] });
  });

  it('creates, validates, edits, duplicates, archives and restores a template with audit rows', async () => {
    const created = await as(owner).post('/whatsapp/templates', {
      name: 'تذكير التجديد',
      category: 'RENEWAL_REMINDER',
      body: 'مرحباً {name}، اشتراكك في {package} ينتهي في {end_date}',
      providerTemplateName: 'membership_renewal',
      language: 'ar',
      bodyVariables: ['name', 'package', 'end_date'],
    }).expect(201);
    expect(created.body).toMatchObject({ mediaType: 'NONE', headerVariables: [], archivedAt: null, defaultKey: null });
    const id = created.body.id as string;

    await as(owner).post('/whatsapp/templates', { name: 'Bad', category: 'WELCOME', body: 'Hi {nickname}' }).expect(400);
    await as(owner).post('/whatsapp/templates', { name: 'Bad', category: 'WELCOME', body: 'Ends {end_date}' }).expect(400);
    await as(owner).patch(`/whatsapp/templates/${id}`, { bodyVariables: ['name', 'package'] }).expect(400);
    await as(owner).post('/whatsapp/templates', { name: 'تذكير التجديد', category: 'GENERAL', body: 'Hi' }).expect(409);

    const edited = await as(owner).patch(`/whatsapp/templates/${id}`, { body: 'أهلاً {name}، {package} ينتهي {end_date}' }).expect(200);
    expect(edited.body.characterCount).toBe([...'أهلاً {name}، {package} ينتهي {end_date}'].length);

    const copy = await as(owner).post(`/whatsapp/templates/${id}/duplicate`).expect(201);
    expect(copy.body.name).toBe('تذكير التجديد - نسخة');
    expect(copy.body.bodyVariables).toEqual(['name', 'package', 'end_date']);

    await as(owner).post(`/whatsapp/templates/${id}/archive`).expect(200);
    await as(owner).patch(`/whatsapp/templates/${id}`, { name: 'x' }).expect(409);
    const live = await as(owner).get('/whatsapp/templates').expect(200);
    expect(live.body.items.map((t: { id: string }) => t.id)).not.toContain(id);
    const all = await as(owner).get('/whatsapp/templates?includeArchived=true&search=التجديد').expect(200);
    expect(all.body.items.map((t: { id: string }) => t.id)).toContain(id);
    await as(owner).post(`/whatsapp/templates/${id}/restore`).expect(200);

    const actions = (await prisma.auditLog.findMany({ where: { entity: 'whatsapp_template' }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining([
      'WHATSAPP_TEMPLATE_CREATED', 'WHATSAPP_TEMPLATE_UPDATED', 'WHATSAPP_TEMPLATE_ARCHIVED', 'WHATSAPP_TEMPLATE_RESTORED',
    ]));
  });

  it('loads the built-in templates once', async () => {
    const first = await as(owner).post('/whatsapp/templates/defaults').expect(200);
    expect(first.body.created).toBeGreaterThan(0);
    const second = await as(owner).post('/whatsapp/templates/defaults').expect(200);
    expect(second.body).toEqual({ created: 0, total: first.body.total });
  });

  it('stores only non-secret Cloud API identifiers and never sends', async () => {
    const empty = await as(owner).get('/whatsapp/settings').expect(200);
    expect(empty.body).toMatchObject({ provider: 'META_CLOUD_API', defaultCountryCode: '249', status: 'NOT_CONFIGURED', sendingAvailable: false, updatedAt: null });

    await as(owner).put('/whatsapp/settings', { defaultCountryCode: '249', accessToken: 'EAAG-secret' }).expect(400);
    await as(owner).put('/whatsapp/settings', { defaultCountryCode: '+249' }).expect(400);
    await as(owner).put('/whatsapp/settings', { defaultCountryCode: '249', phoneNumberId: 'abc' }).expect(400);

    const saved = await as(owner).put('/whatsapp/settings', {
      defaultCountryCode: '249', phoneNumberId: '106540352242922', businessAccountId: '102290129340398', displayPhoneNumber: '+249 912 344 135',
    }).expect(200);
    expect(saved.body).toMatchObject({ phoneNumberId: '106540352242922', businessAccountId: '102290129340398', sendingAvailable: false });
    expect(['NOT_CONFIGURED', 'CONFIGURED_NOT_CONNECTED']).toContain(saved.body.status);
    expect(JSON.stringify(saved.body)).not.toMatch(/token":"/i);

    const cleared = await as(owner).put('/whatsapp/settings', { defaultCountryCode: '20', phoneNumberId: null }).expect(200);
    expect(cleared.body).toMatchObject({ defaultCountryCode: '20', phoneNumberId: null, businessAccountId: '102290129340398', status: 'NOT_CONFIGURED' });
    expect(await prisma.whatsappSettings.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'WHATSAPP_SETTINGS_UPDATED' } })).toBe(2);
  });
});
