import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString('base64');

describe('store catalog (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: string;
  let manager: string;
  let reception: string;
  let trainer: string;
  let branchA: string;
  let branchB: string;
  let piece: string;
  let carton: string;

  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    owner = (await staffWithToken(app, prisma, '+249900000901', [{ role: 'OWNER' }])).token;
    branchA = (await api().post('/branches').set(auth(owner)).send({ code: 'CATA', name: 'Catalog A' }).expect(201)).body.id;
    branchB = (await api().post('/branches').set(auth(owner)).send({ code: 'CATB', name: 'Catalog B' }).expect(201)).body.id;
    manager = (await staffWithToken(app, prisma, '+249900000902', [{ role: 'BRANCH_MANAGER', branchId: branchA }])).token;
    reception = (await staffWithToken(app, prisma, '+249900000903', [{ role: 'RECEPTIONIST', branchId: branchA }])).token;
    trainer = (await staffWithToken(app, prisma, '+249900000904', [{ role: 'TRAINER', branchId: branchA }])).token;
    const units = await api().get('/catalog/units').set(auth(reception)).expect(200);
    piece = units.body.find((unit: { code: string }) => unit.code === 'piece').id;
    carton = units.body.find((unit: { code: string }) => unit.code === 'carton').id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('seeds system units and lets only the owner add or change units', async () => {
    const units = await api().get('/catalog/units').set(auth(owner)).expect(200);
    expect(units.body.filter((unit: { isSystem: boolean }) => unit.isSystem)).toHaveLength(11);
    await api().post('/catalog/units').set(auth(manager)).send({ code: 'scoop', nameAr: 'سكوب', nameEn: 'Scoop' }).expect(403);
    const scoop = await api().post('/catalog/units').set(auth(owner)).send({ code: 'Scoop', nameAr: 'سكوب', nameEn: 'Scoop' }).expect(201);
    expect(scoop.body.code).toBe('scoop');
    await api().post('/catalog/units').set(auth(owner)).send({ code: 'scoop', nameAr: 'x', nameEn: 'x' }).expect(409);
    await api().patch(`/catalog/units/${piece}`).set(auth(owner)).send({ nameAr: 'حبة' }).expect(409);
    await api().patch(`/catalog/units/${scoop.body.id}`).set(auth(owner)).send({ isActive: false }).expect(200);
    await api().get('/catalog/units').set(auth(trainer)).expect(403);
  });

  it('keeps categories inside one branch and enforces their rules', async () => {
    await api().post('/catalog/categories').set(auth(reception)).send({ branchId: branchA, name: 'مكملات' }).expect(403);
    await api().post('/catalog/categories').set(auth(manager)).send({ branchId: branchB, name: 'مكملات' }).expect(403);
    const parent = await api().post('/catalog/categories').set(auth(manager)).send({ branchId: branchA, name: 'مكملات غذائية' }).expect(201);
    const child = await api().post('/catalog/categories').set(auth(manager)).send({ branchId: branchA, name: 'بروتين', parentId: parent.body.id }).expect(201);
    await api().post('/catalog/categories').set(auth(manager)).send({ branchId: branchA, name: 'بروتين', parentId: parent.body.id }).expect(409);
    const other = await api().post('/catalog/categories').set(auth(owner)).send({ branchId: branchB, name: 'Drinks' }).expect(201);
    await api().post('/catalog/categories').set(auth(owner)).send({ branchId: branchA, name: 'Cross', parentId: other.body.id }).expect(400);
    await api().patch(`/catalog/categories/${parent.body.id}`).set(auth(manager)).send({ parentId: child.body.id }).expect(400);

    const listed = await api().get(`/catalog/categories?branchId=${branchA}`).set(auth(reception)).expect(200);
    expect(listed.body.map((category: { name: string }) => category.name).sort()).toEqual(['بروتين', 'مكملات غذائية'].sort());
    expect(listed.body.find((category: { id: string }) => category.id === parent.body.id).childCount).toBe(1);
    await api().get(`/catalog/categories?branchId=${branchB}`).set(auth(reception)).expect(403);
  });

  it('creates, searches, archives and restores branch-local products with per-action permissions', async () => {
    const category = (await api().get(`/catalog/categories?branchId=${branchA}&search=بروتين`).set(auth(manager)).expect(200)).body[0];
    const body = {
      branchId: branchA, name: 'علبة واي بروتين', description: '2 كجم', code: 'WHEY-2', categoryId: category.id,
      price: '95000.00', baseUnitId: piece, unitOptions: [{ unitId: carton, factor: '6', forSale: true, forPurchase: true }],
    };
    await api().post('/catalog/products').set(auth(reception)).send(body).expect(403);
    await api().post('/catalog/products').set(auth(manager)).send({ ...body, price: '-1' }).expect(400);
    await api().post('/catalog/products').set(auth(manager)).send({ ...body, unitOptions: [{ unitId: piece, factor: '1', forSale: true, forPurchase: false }] }).expect(400);
    const created = await api().post('/catalog/products').set(auth(manager)).send(body).expect(201);
    expect(created.body).toMatchObject({
      name: 'علبة واي بروتين', price: '95000.00', currency: 'SDG', code: 'WHEY-2', showInPos: true, showInStore: false, status: 'ACTIVE',
      category: { id: category.id }, baseUnit: { code: 'piece' },
    });
    expect(created.body.unitOptions).toEqual([expect.objectContaining({ factor: '6.000', forSale: true, forPurchase: true })]);

    // Without a code: allowed. Same name in another branch: a separate product.
    await api().post('/catalog/products').set(auth(manager)).send({ branchId: branchA, name: 'شاي', price: '3000', baseUnitId: piece }).expect(201);
    const inB = await api().post('/catalog/products').set(auth(owner)).send({ branchId: branchB, name: 'علبة واي بروتين', price: '90000', baseUnitId: piece }).expect(201);
    await api().get(`/catalog/products/${inB.body.id}`).set(auth(manager)).expect(403);
    await api().post('/catalog/products').set(auth(owner)).send({ branchId: branchA, name: 'Bad', price: '1', baseUnitId: piece, categoryId: (await api().get(`/catalog/categories?branchId=${branchB}`).set(auth(owner))).body[0].id }).expect(400);

    await api().get(`/catalog/products?branchId=${branchA}`).set(auth(trainer)).expect(403);
    const list = await api().get(`/catalog/products?branchId=${branchA}&search=whey`).set(auth(reception)).expect(200);
    expect(list.body.items.map((item: { id: string }) => item.id)).toEqual([created.body.id]);
    const parentCategory = (await api().get(`/catalog/categories?branchId=${branchA}&search=مكملات`).set(auth(manager))).body[0];
    const byParent = await api().get(`/catalog/products?branchId=${branchA}&categoryId=${parentCategory.id}`).set(auth(manager)).expect(200);
    expect(byParent.body.total).toBe(1);

    await api().post(`/catalog/categories/${category.id}/archive`).set(auth(manager)).expect(409);

    const updated = await api().patch(`/catalog/products/${created.body.id}`).set(auth(manager)).send({ price: '97000', showInStore: true, code: '' }).expect(200);
    expect(updated.body).toMatchObject({ price: '97000.00', showInStore: true, code: null });
    await api().patch(`/catalog/products/${created.body.id}`).set(auth(reception)).send({ price: '1' }).expect(403);

    await api().post(`/catalog/products/${created.body.id}/archive`).set(auth(reception)).expect(403);
    await api().post(`/catalog/products/${created.body.id}/archive`).set(auth(manager)).expect(200);
    const active = await api().get(`/catalog/products?branchId=${branchA}`).set(auth(manager)).expect(200);
    expect(active.body.items.map((item: { id: string }) => item.id)).not.toContain(created.body.id);
    const archived = await api().get(`/catalog/products?branchId=${branchA}&status=ARCHIVED`).set(auth(manager)).expect(200);
    expect(archived.body.items.map((item: { id: string }) => item.id)).toEqual([created.body.id]);
    await api().patch(`/catalog/products/${created.body.id}`).set(auth(manager)).send({ price: '1' }).expect(409);
    await api().post(`/catalog/products/${created.body.id}/restore`).set(auth(manager)).expect(200);

    const audit = await prisma.auditLog.findMany({ where: { entity: 'product', entityId: created.body.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((row) => row.action)).toEqual(['PRODUCT_CREATED', 'PRODUCT_UPDATED', 'PRODUCT_ARCHIVED', 'PRODUCT_RESTORED']);
    expect(audit[1]?.data).toMatchObject({ previousPrice: '95000.00', price: '97000.00' });
  });

  it('validates, de-duplicates, retires and reuses barcodes per branch', async () => {
    const [whey, tea] = (await api().get(`/catalog/products?branchId=${branchA}`).set(auth(manager)).expect(200)).body.items
      .sort((a: { name: string }, b: { name: string }) => (a.name === 'شاي' ? 1 : b.name === 'شاي' ? -1 : 0));
    const inB = (await api().get(`/catalog/products?branchId=${branchB}`).set(auth(owner)).expect(200)).body.items[0];

    await api().post(`/catalog/products/${whey.id}/barcodes`).set(auth(manager)).send({ symbology: 'EAN13', value: '4006381333932' }).expect(400);
    const added = await api().post(`/catalog/products/${whey.id}/barcodes`).set(auth(manager)).send({ symbology: 'EAN13', value: ' 4006381333931 ' }).expect(201);
    expect(added.body.barcodes).toEqual([expect.objectContaining({ value: '4006381333931', symbology: 'EAN13' })]);
    const clash = await api().post(`/catalog/products/${tea.id}/barcodes`).set(auth(manager)).send({ symbology: 'EAN13', value: '4006381333931' }).expect(409);
    expect(clash.body.message).toContain('علبة واي بروتين');
    await api().post(`/catalog/products/${inB.id}/barcodes`).set(auth(owner)).send({ symbology: 'EAN13', value: '4006381333931' }).expect(201);

    const found = await api().get(`/catalog/products?branchId=${branchA}&search=4006381333931`).set(auth(reception)).expect(200);
    expect(found.body.items.map((item: { id: string }) => item.id)).toEqual([whey.id]);

    const barcodeId = added.body.barcodes[0].id;
    await api().post(`/catalog/products/${whey.id}/barcodes/${barcodeId}/retire`).set(auth(reception)).send({}).expect(403);
    const retired = await api().post(`/catalog/products/${whey.id}/barcodes/${barcodeId}/retire`).set(auth(manager)).send({ reason: 'label replaced' }).expect(200);
    expect(retired.body.barcodes).toEqual([]);
    expect(retired.body.barcodeHistory).toEqual([expect.objectContaining({ value: '4006381333931', status: 'RETIRED', retireReason: 'label replaced' })]);
    await api().post(`/catalog/products/${tea.id}/barcodes`).set(auth(manager)).send({ symbology: 'EAN13', value: '4006381333931' }).expect(409);
    const reused = await api().post(`/catalog/products/${tea.id}/barcodes`).set(auth(manager))
      .send({ symbology: 'EAN13', value: '4006381333931', reuseReason: 'old stock relabelled' }).expect(201);
    expect(reused.body.barcodes[0].value).toBe('4006381333931');

    const generated = await api().post(`/catalog/products/${whey.id}/barcodes`).set(auth(manager)).send({ symbology: 'EAN13', generate: true }).expect(201);
    expect(generated.body.barcodes[0].value).toMatch(/^2\d{12}$/);
    await api().post(`/catalog/products/${whey.id}/barcodes`).set(auth(manager)).send({ symbology: 'QR', generate: true }).expect(400);
    const qr = await api().post(`/catalog/products/${whey.id}/barcodes`).set(auth(manager)).send({ symbology: 'QR', value: ' arimas:whey ' }).expect(201);
    expect(qr.body.barcodes.map((barcode: { value: string }) => barcode.value)).toContain(' arimas:whey ');
    const actions = await prisma.auditLog.findMany({ where: { entity: 'product', entityId: tea.id }, select: { action: true } });
    expect(actions.map((row) => row.action)).toContain('PRODUCT_BARCODE_REUSED');
  });

  it('stores, serves, reorders and removes product images', async () => {
    const product = (await api().get(`/catalog/products?branchId=${branchA}&search=شاي`).set(auth(manager)).expect(200)).body.items[0];
    await api().post(`/catalog/products/${product.id}/images`).set(auth(manager)).send({ contentType: 'image/jpeg', dataBase64: PNG }).expect(400);
    await api().post(`/catalog/products/${product.id}/images`).set(auth(reception)).send({ contentType: 'image/png', dataBase64: PNG }).expect(403);
    const first = await api().post(`/catalog/products/${product.id}/images`).set(auth(manager)).send({ contentType: 'image/png', dataBase64: PNG }).expect(201);
    const second = await api().post(`/catalog/products/${product.id}/images`).set(auth(manager)).send({ contentType: 'image/jpeg', dataBase64: JPEG }).expect(201);
    const [a, b] = second.body.images;
    expect(first.body.primaryImageId).toBe(a.id);
    const data = await api().get(`/catalog/products/${product.id}/images/${a.id}`).set(auth(reception)).expect(200);
    expect(data.body).toEqual({ id: a.id, contentType: 'image/png', dataBase64: PNG });

    await api().put(`/catalog/products/${product.id}/images/order`).set(auth(manager)).send({ imageIds: [b.id] }).expect(400);
    const reordered = await api().put(`/catalog/products/${product.id}/images/order`).set(auth(manager)).send({ imageIds: [b.id, a.id] }).expect(200);
    expect(reordered.body.primaryImageId).toBe(b.id);
    const removed = await api().delete(`/catalog/products/${product.id}/images/${b.id}`).set(auth(manager)).expect(200);
    expect(removed.body.images).toEqual([expect.objectContaining({ id: a.id, position: 0 })]);
    const listed = await api().get(`/catalog/products?branchId=${branchA}&search=شاي`).set(auth(reception)).expect(200);
    expect(listed.body.items[0]).toMatchObject({ primaryImageId: a.id, imageCount: 1 });
  });
});
