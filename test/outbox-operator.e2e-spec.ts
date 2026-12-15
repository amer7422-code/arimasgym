import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase, staffWithToken } from './helpers';

describe('outbox dead-letter operator API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken = '';
  let ownerId = '';
  let managerToken = '';
  let branchId = '';
  let eventId = '';
  const workerId = 'outbox-e2e-worker-001';
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (path: string) => http().get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object) => http().post(path).set('Authorization', `Bearer ${token}`).send(body),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    const owner = await staffWithToken(app, prisma, '+249980000001', [{ role: 'OWNER' }]);
    ownerToken = owner.token;
    ownerId = owner.userId;
    const branch = await as(ownerToken).post('/branches', { code: 'OUT1', name: 'Outbox ops' }).expect(201);
    branchId = branch.body.id;
    managerToken = (await staffWithToken(app, prisma, '+249980000002', [{ role: 'BRANCH_MANAGER', branchId }])).token;
    eventId = randomUUID();
    await prisma.outboxEvent.create({
      data: {
        id: eventId,
        eventType: 'test.event.failed',
        schemaVersion: 1,
        occurredAt: new Date(),
        aggregateType: 'test_aggregate',
        aggregateId: randomUUID(),
        aggregateVersion: 1,
        branchId,
        payload: { recordId: randomUUID(), result: 'test' },
        status: 'DEAD_LETTER',
        attempts: 8,
        lastError: 'Error: delivery failed',
      },
    });
    await prisma.workerHeartbeat.create({
      data: {
        workerId,
        host: 'test-host',
        processId: 123,
        startedAt: new Date(),
        lastPollAt: new Date(),
        lastSuccessfulPollAt: new Date(),
        lastBatchClaimed: 2,
        lastBatchDelivered: 2,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('restricts dead-letter inspection and replay to the owner and never returns payloads', async () => {
    await as(managerToken).get('/outbox/dead-letters').expect(403);
    const listed = await as(ownerToken).get('/outbox/dead-letters').expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({
      id: eventId, eventType: 'test.event.failed',
      aggregateType: 'test_aggregate', branchId, attempts: 8, replayCount: 0,
    });
    expect(listed.body.items[0]).not.toHaveProperty('payload');
    await as(ownerToken).get('/outbox/dead-letters?limit=101').expect(400);
  });

  it('restricts worker heartbeat inspection to the owner and returns only operational metadata', async () => {
    await as(managerToken).get('/outbox/workers').expect(403);

    const listed = await as(ownerToken).get('/outbox/workers').expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({
      workerId, host: 'test-host', processId: 123,
      lastBatchClaimed: 2, lastBatchDelivered: 2,
    });
    expect(listed.body.items[0]).not.toHaveProperty('payload');
    expect(listed.body.items[0]).not.toHaveProperty('event');
    await as(ownerToken).get('/outbox/workers?limit=101').expect(400);
  });

  it('replays once and writes an immutable actor-attributed audit record', async () => {
    await as(managerToken).post(`/outbox/dead-letters/${eventId}/replay`, { reasonCode: 'OPERATOR_REVIEWED' }).expect(403);
    await as(ownerToken).post(`/outbox/dead-letters/${eventId}/replay`, { reasonCode: 'BAD_REASON' }).expect(400);
    await as(ownerToken).post(`/outbox/dead-letters/${eventId}/replay`, { reasonCode: 'OPERATOR_REVIEWED' }).expect(200).expect({ replayed: true });

    const replayed = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(replayed).toMatchObject({ status: 'PENDING', attempts: 0, replayCount: 1, lockedBy: null, leaseExpiresAt: null });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'OUTBOX_DEAD_LETTER_REPLAYED', entityId: eventId },
    });
    expect(audit).toMatchObject({
      actorUserId: ownerId, actorRoles: ['OWNER'], branchId, entity: 'outbox_event',
    });
    expect(audit.data).toMatchObject({ reasonCode: 'OPERATOR_REVIEWED', eventType: 'test.event.failed' });

    await as(ownerToken).post(`/outbox/dead-letters/${eventId}/replay`, { reasonCode: 'OPERATOR_REVIEWED' }).expect(409);
    expect(await prisma.auditLog.count({ where: { action: 'OUTBOX_DEAD_LETTER_REPLAYED', entityId: eventId } })).toBe(1);
    expect((await as(ownerToken).get('/outbox/dead-letters').expect(200)).body.items).toHaveLength(0);
  });
});
