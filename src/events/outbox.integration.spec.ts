import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { OutboxService } from './outbox.service';
import type { PrismaService } from '../prisma/prisma.service';

const prisma = new PrismaClient();
const outbox = new OutboxService(prisma as unknown as PrismaService);
const aggregateIds: string[] = [];

async function createEvent(aggregateId = randomUUID(), aggregateVersion = 1) {
  aggregateIds.push(aggregateId);
  return prisma.outboxEvent.create({
    data: {
      id: randomUUID(),
      eventType: 'test.event.created',
      schemaVersion: 1,
      occurredAt: new Date(),
      aggregateType: 'test_aggregate',
      aggregateId,
      aggregateVersion,
      payload: { aggregateId, aggregateVersion },
    },
  });
}

describe('OutboxService PostgreSQL acceptance', () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for Outbox integration tests');
    await prisma.$connect();
  });

  afterAll(async () => {
    if (aggregateIds.length) {
      const events = await prisma.outboxEvent.findMany({
        where: { aggregateId: { in: aggregateIds } },
        select: { id: true },
      });
      const eventIds = events.map((event) => event.id);
      if (eventIds.length) {
        await prisma.consumerInbox.deleteMany({ where: { eventId: { in: eventIds } } });
        await prisma.outboxEvent.deleteMany({ where: { id: { in: eventIds } } });
      }
    }
    await prisma.$disconnect();
  });

  it('claims concurrent batches without delivering the same row twice', async () => {
    const firstEvent = await createEvent();
    const secondEvent = await createEvent();

    const [firstBatch, secondBatch] = await Promise.all([
      outbox.claimBatch('integration-worker-a', 1, 60),
      outbox.claimBatch('integration-worker-b', 1, 60),
    ]);

    const claimedIds = [...firstBatch, ...secondBatch].map((event) => event.id);
    expect(claimedIds).toHaveLength(2);
    expect(new Set(claimedIds).size).toBe(2);
    expect(claimedIds).toEqual(expect.arrayContaining([firstEvent.id, secondEvent.id]));
  });

  it('blocks later aggregate versions until the earlier event is delivered', async () => {
    const aggregateId = randomUUID();
    const earlier = await createEvent(aggregateId, 1);
    const later = await createEvent(aggregateId, 2);

    const firstBatch = await outbox.claimBatch('ordering-worker-a', 10, 60);
    expect(firstBatch.map((event) => event.id)).toContain(earlier.id);
    expect(firstBatch.map((event) => event.id)).not.toContain(later.id);

    const secondWorkerBatch = await outbox.claimBatch('ordering-worker-b', 10, 60);
    expect(secondWorkerBatch.map((event) => event.id)).not.toContain(later.id);

    const earlierClaim = firstBatch.find((event) => event.id === earlier.id);
    expect(earlierClaim).toBeDefined();
    await expect(outbox.markDelivered(earlier.id, earlierClaim!.leaseToken)).resolves.toBe(true);

    const afterDelivery = await outbox.claimBatch('ordering-worker-c', 10, 60);
    expect(afterDelivery.map((event) => event.id)).toContain(later.id);
  });

  it('recovers an expired lease and fences the previous worker token', async () => {
    const event = await createEvent();
    const oldClaims = await outbox.claimBatch('lease-worker-old', 100, 10);
    const oldClaim = oldClaims.find((claim) => claim.id === event.id);
    expect(oldClaim?.id).toBe(event.id);
    if (!oldClaim) throw new Error('Expected event to be claimed');

    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { leaseExpiresAt: new Date(Date.now() - 1_000) },
    });

    await expect(outbox.markDelivered(event.id, oldClaim.leaseToken)).resolves.toBe(false);
    await expect(outbox.markFailed(event.id, oldClaim.leaseToken, new Error('stale worker')))
      .resolves.toBeNull();

    const newClaims = await outbox.claimBatch('lease-worker-new', 100, 60);
    const newClaim = newClaims.find((claim) => claim.id === event.id);
    expect(newClaim?.id).toBe(event.id);
    if (!newClaim) throw new Error('Expected expired event to be reclaimed');
    expect(newClaim.leaseToken).not.toBe(oldClaim.leaseToken);
    await expect(outbox.markDelivered(event.id, newClaim.leaseToken)).resolves.toBe(true);
  });

  it('deduplicates consumer processing in PostgreSQL', async () => {
    const event = await createEvent();
    let handlerCalls = 0;
    const handler = async () => {
      handlerCalls += 1;
      return 'processed';
    };

    await expect(outbox.processOnce('integration-consumer', event.id, handler))
      .resolves.toEqual({ duplicate: false, result: 'processed' });
    await expect(outbox.processOnce('integration-consumer', event.id, handler))
      .resolves.toEqual({ duplicate: true });
    expect(handlerCalls).toBe(1);
  });

  it('rolls back an appended event with its source transaction', async () => {
    const aggregateId = randomUUID();
    aggregateIds.push(aggregateId);

    await expect(prisma.$transaction(async (tx) => {
      await outbox.append(tx, {
        eventType: 'test.event.created',
        aggregateType: 'test_aggregate',
        aggregateId,
        payload: { aggregateId },
      });
      throw new Error('force source transaction rollback');
    })).rejects.toThrow('force source transaction rollback');

    await expect(prisma.outboxEvent.count({ where: { aggregateId } })).resolves.toBe(0);
  });
});
