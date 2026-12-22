import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { OutboxService } from './outbox.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const outbox = new OutboxService(prisma as unknown as PrismaService, audit);
let operatorUserId = '';
const aggregateIds: string[] = [];

async function createEvent(aggregateId = randomUUID(), aggregateVersion = 1, eventType = 'test.event.created') {
  aggregateIds.push(aggregateId);
  return prisma.outboxEvent.create({
    data: {
      id: randomUUID(),
      eventType,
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
    const operatorPhone = '+1555' + randomUUID().replace(/-/g, '').slice(0, 10).split('').map((digit) => (parseInt(digit, 16) % 10).toString()).join('');
    const operator = await prisma.user.create({ data: { phone: operatorPhone } });
    operatorUserId = operator.id;
  });

  afterEach(async () => {
    // Keep each acceptance test independent: no PROCESSING/PENDING rows may
    // influence a later claimBatch() invocation in the same PostgreSQL schema.
    if (!aggregateIds.length) return;
    const ids = [...aggregateIds];
    aggregateIds.length = 0;
    const events = await prisma.outboxEvent.findMany({
      where: { aggregateId: { in: ids } },
      select: { id: true },
    });
    const eventIds = events.map((event) => event.id);
    if (eventIds.length) {
      await prisma.consumerInbox.deleteMany({ where: { eventId: { in: eventIds } } });
      for (const eventId of eventIds) {
        await prisma.$executeRaw`DELETE FROM outbox_consumer_deliveries WHERE event_id = ${eventId}::uuid`;
      }
      await prisma.outboxEvent.deleteMany({ where: { id: { in: eventIds } } });
    }
  });

  afterAll(async () => {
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

  it('does not claim another subscribed event type through the wrong handler registration', async () => {
    const firstEvent = await createEvent(randomUUID(), 1, 'test.event.created');
    const secondEvent = await createEvent(randomUUID(), 1, 'test.other.created');
    const consumerName = 'integration-multi-event-consumer';

    const firstClaims = await outbox.claimConsumerBatch(
      'multi-event-worker-a', consumerName, ['test.event.created'], 10, 60,
    );
    expect(firstClaims.map((claim) => claim.id)).toContain(firstEvent.id);
    expect(firstClaims.map((claim) => claim.id)).not.toContain(secondEvent.id);
    await expect(outbox.markConsumerDelivered(
      consumerName, firstEvent.id, firstClaims.find((claim) => claim.id === firstEvent.id)!.consumerLeaseToken,
    )).resolves.toBe(true);

    const secondClaims = await outbox.claimConsumerBatch(
      'multi-event-worker-b', consumerName, ['test.other.created'], 10, 60,
    );
    expect(secondClaims.map((claim) => claim.id)).toContain(secondEvent.id);
    await expect(outbox.markConsumerDelivered(
      consumerName, secondEvent.id, secondClaims.find((claim) => claim.id === secondEvent.id)!.consumerLeaseToken,
    )).resolves.toBe(true);
  });

  it('delivers to an additional consumer after the primary event is globally delivered', async () => {
    const event = await createEvent();
    const consumerName = 'integration-independent-consumer';

    const primaryClaims = await outbox.claimBatch('primary-first-worker', 10, 60, ['test.event.created']);
    const primaryClaim = primaryClaims.find((claim) => claim.id === event.id);
    expect(primaryClaim).toBeDefined();
    await expect(outbox.markDelivered(event.id, primaryClaim!.leaseToken)).resolves.toBe(true);

    const consumerClaims = await outbox.claimConsumerBatch(
      'consumer-after-primary', consumerName, ['test.event.created'], 10, 60,
    );
    const consumerClaim = consumerClaims.find((claim) => claim.id === event.id);
    expect(consumerClaim).toBeDefined();
    expect(consumerClaim?.consumerLeaseToken).toBeTruthy();
    await expect(outbox.markConsumerDelivered(consumerName, event.id, consumerClaim!.consumerLeaseToken)).resolves.toBe(true);
  });

  it('keeps primary delivery available when the additional consumer claims first', async () => {
    const event = await createEvent();
    const consumerName = 'integration-consumer-first';

    const consumerClaims = await outbox.claimConsumerBatch(
      'consumer-first-worker', consumerName, ['test.event.created'], 10, 60,
    );
    const consumerClaim = consumerClaims.find((claim) => claim.id === event.id);
    expect(consumerClaim).toBeDefined();
    await expect(outbox.markConsumerDelivered(consumerName, event.id, consumerClaim!.consumerLeaseToken)).resolves.toBe(true);

    const primaryClaims = await outbox.claimBatch('primary-after-consumer', 10, 60, ['test.event.created']);
    const primaryClaim = primaryClaims.find((claim) => claim.id === event.id);
    expect(primaryClaim).toBeDefined();
    await expect(outbox.markDelivered(event.id, primaryClaim!.leaseToken)).resolves.toBe(true);
  });

  it('retries additional consumer delivery independently after its own failure', async () => {
    const event = await createEvent();
    const consumerName = 'integration-independent-retry';
    const primaryClaims = await outbox.claimBatch('retry-primary-worker', 10, 60, ['test.event.created']);
    const primaryClaim = primaryClaims.find((claim) => claim.id === event.id);
    expect(primaryClaim).toBeDefined();
    await expect(outbox.markDelivered(event.id, primaryClaim!.leaseToken)).resolves.toBe(true);

    const firstClaims = await outbox.claimConsumerBatch('retry-consumer-worker-a', consumerName, ['test.event.created'], 10, 60);
    const first = firstClaims.find((claim) => claim.id === event.id);
    expect(first).toBeDefined();
    await expect(outbox.markConsumerFailed(consumerName, event.id, first!.consumerLeaseToken, new Error('temporary failure'))).resolves.toBe(true);
    await prisma.$executeRaw`UPDATE outbox_consumer_deliveries SET available_at = NOW() - INTERVAL '1 second' WHERE consumer_name = ${consumerName} AND event_id = ${event.id}::uuid`;

    const retryClaims = await outbox.claimConsumerBatch('retry-consumer-worker-b', consumerName, ['test.event.created'], 10, 60);
    const retry = retryClaims.find((claim) => claim.id === event.id);
    expect(retry).toBeDefined();
    expect(retry?.attempts).toBe(2);
    await expect(outbox.markConsumerDelivered(consumerName, event.id, retry!.consumerLeaseToken)).resolves.toBe(true);
    expect((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } })).status).toBe('DELIVERED');
  });

  it('allows only one worker to claim a consumer delivery at a time', async () => {
    const event = await createEvent();
    const consumerName = 'integration-consumer-concurrency';
    const [first, second] = await Promise.all([
      outbox.claimConsumerBatch('consumer-race-a', consumerName, ['test.event.created'], 10, 60),
      outbox.claimConsumerBatch('consumer-race-b', consumerName, ['test.event.created'], 10, 60),
    ]);
    const claims = [...first, ...second].filter((claim) => claim.id === event.id);
    expect(claims).toHaveLength(1);
    await expect(outbox.markConsumerDelivered(consumerName, event.id, claims[0].consumerLeaseToken)).resolves.toBe(true);
  });

  it('lists and owner-replays an independent consumer dead letter', async () => {
    const event = await createEvent();
    const consumerName = 'integration-consumer-dead-letter';
    const claims = await outbox.claimConsumerBatch('consumer-dead-worker', consumerName, ['test.event.created'], 10, 60);
    const claim = claims.find((item) => item.id === event.id);
    expect(claim).toBeDefined();
    await expect(outbox.markConsumerDeadLetter(
      consumerName, event.id, claim!.consumerLeaseToken, 'InvalidConsumerPayload',
    )).resolves.toBe(true);

    await expect(outbox.replayConsumerDeadLetter(
      event.id, consumerName, { userId: operatorUserId, roles: ['BRANCH_MANAGER'] }, 'OPERATOR_REVIEWED',
    )).rejects.toThrow('Only an owner may replay dead-letter deliveries');

    const auditSpy = jest.spyOn(audit, 'record').mockRejectedValueOnce(new Error('audit store unavailable'));
    await expect(outbox.replayConsumerDeadLetter(
      event.id, consumerName, { userId: operatorUserId, roles: ['OWNER'] }, 'OPERATOR_REVIEWED',
    )).rejects.toThrow('audit store unavailable');
    const stillDead = await prisma.$queryRaw<Array<{ status: string }>>`
      SELECT status FROM outbox_consumer_deliveries
      WHERE consumer_name = ${consumerName} AND event_id = ${event.id}::uuid
    `;
    expect(stillDead).toEqual([{ status: 'DEAD_LETTER' }]);
    auditSpy.mockRestore();

    await expect(outbox.replayConsumerDeadLetter(
      event.id, consumerName, { userId: operatorUserId, roles: ['OWNER'] }, 'OPERATOR_REVIEWED',
    )).resolves.toBe(true);
    const replayed = await outbox.claimConsumerBatch('consumer-dead-replay', consumerName, ['test.event.created'], 10, 60);
    expect(replayed.map((item) => item.id)).toContain(event.id);
    expect(replayed.find((item) => item.id === event.id)?.attempts).toBe(1);
    await expect(outbox.markConsumerDelivered(consumerName, event.id, replayed.find((item) => item.id === event.id)!.consumerLeaseToken)).resolves.toBe(true);
  });

  it('reconciles a committed ConsumerInbox marker after an interrupted delivery acknowledgement', async () => {
    const event = await createEvent();
    const consumerName = 'integration-consumer-ack-recovery';
    const claims = await outbox.claimConsumerBatch('consumer-ack-worker', consumerName, ['test.event.created'], 10, 60);
    expect(claims.map((claim) => claim.id)).toContain(event.id);

    await expect(outbox.processOnce(consumerName, event.id, async () => 'committed')).resolves.toEqual({
      duplicate: false, result: 'committed',
    });
    // Simulate a process crash after the inbox transaction committed but before
    // markConsumerDelivered could persist its acknowledgement.
    const nextClaims = await outbox.claimConsumerBatch('consumer-ack-recovery', consumerName, ['test.event.created'], 10, 60);
    expect(nextClaims.map((claim) => claim.id)).not.toContain(event.id);
    const delivery = await prisma.$queryRaw<Array<{ status: string }>>`
      SELECT status FROM outbox_consumer_deliveries
      WHERE consumer_name = ${consumerName} AND event_id = ${event.id}::uuid
    `;
    expect(delivery).toEqual([{ status: 'DELIVERED' }]);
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

  it('rolls back the inbox marker and consumer database effect on failure, then permits retry', async () => {
    const event = await createEvent();
    const consumerName = 'integration-rollback-consumer';
    const sideEffectAggregateId = randomUUID();
    aggregateIds.push(sideEffectAggregateId);

    await expect(outbox.processOnce(consumerName, event.id, async (tx) => {
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          eventType: 'test.consumer_effect.created',
          schemaVersion: 1,
          occurredAt: new Date(),
          aggregateType: 'test_consumer_effect',
          aggregateId: sideEffectAggregateId,
          aggregateVersion: 1,
          payload: { aggregateId: sideEffectAggregateId },
        },
      });
      throw new Error('consumer database effect failed');
    })).rejects.toThrow('consumer database effect failed');

    await expect(prisma.consumerInbox.count({
      where: { consumerName, eventId: event.id },
    })).resolves.toBe(0);
    await expect(prisma.outboxEvent.count({
      where: { aggregateId: sideEffectAggregateId },
    })).resolves.toBe(0);

    await expect(outbox.processOnce(consumerName, event.id, async (tx) => {
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          eventType: 'test.consumer_effect.created',
          schemaVersion: 1,
          occurredAt: new Date(),
          aggregateType: 'test_consumer_effect',
          aggregateId: sideEffectAggregateId,
          aggregateVersion: 1,
          payload: { aggregateId: sideEffectAggregateId },
        },
      });
      return 'retried';
    })).resolves.toEqual({ duplicate: false, result: 'retried' });

    await expect(prisma.consumerInbox.count({
      where: { consumerName, eventId: event.id },
    })).resolves.toBe(1);
    await expect(prisma.outboxEvent.count({
      where: { aggregateId: sideEffectAggregateId },
    })).resolves.toBe(1);
  });

  it('serializes concurrent processing of the same consumer and event to one handler execution', async () => {
    const event = await createEvent();
    const consumerName = 'integration-concurrent-consumer';
    let handlerCalls = 0;

    const handler = async () => {
      handlerCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return 'processed';
    };

    const results = await Promise.all([
      outbox.processOnce(consumerName, event.id, handler),
      outbox.processOnce(consumerName, event.id, handler),
    ]);

    expect(handlerCalls).toBe(1);
    expect(results.filter((result) => result.duplicate)).toHaveLength(1);
    expect(results.filter((result) => !result.duplicate)).toEqual([
      { duplicate: false, result: 'processed' },
    ]);
    await expect(prisma.consumerInbox.count({
      where: { consumerName, eventId: event.id },
    })).resolves.toBe(1);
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
  it('exhausts retries into dead letter, blocks later aggregate events, and replays safely', async () => {
    const aggregateId = randomUUID();
    const first = await createEvent(aggregateId, 1);
    const second = await createEvent(aggregateId, 2);

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const claims = await outbox.claimBatch('retry-exhaustion-worker', 100, 60);
      const claim = claims.find((item) => item.id === first.id);
      expect(claim?.id).toBe(first.id);
      if (!claim) throw new Error('Expected retry event to be claimed');

      const result = await outbox.markFailed(first.id, claim.leaseToken, new Error('provider unavailable'));
      expect(result).toBe(attempt === 8 ? 'DEAD_LETTER' : 'PENDING');

      if (attempt < 8) {
        await prisma.outboxEvent.update({
          where: { id: first.id },
          data: { availableAt: new Date(Date.now() - 1_000) },
        });
      }
    }

    const deadLetter = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: first.id } });
    expect(deadLetter.status).toBe('DEAD_LETTER');
    expect(deadLetter.attempts).toBe(8);

    const whileDeadLettered = await outbox.claimBatch('blocked-aggregate-worker', 100, 60);
    expect(whileDeadLettered.map((item) => item.id)).not.toContain(second.id);

    await expect(outbox.replayDeadLetter(first.id, { userId: operatorUserId, roles: ['BRANCH_MANAGER'] }, 'OPERATOR_REVIEWED'))
      .rejects.toThrow('Only an owner may replay dead-letter events');
    const auditSpy = jest.spyOn(audit, 'record').mockRejectedValueOnce(new Error('audit store unavailable'));
    await expect(outbox.replayDeadLetter(first.id, { userId: operatorUserId, roles: ['OWNER'] }, 'OPERATOR_REVIEWED'))
      .rejects.toThrow('audit store unavailable');
    expect((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('DEAD_LETTER');
    expect(await prisma.auditLog.count({ where: { action: 'OUTBOX_DEAD_LETTER_REPLAYED', entityId: first.id } })).toBe(0);
    auditSpy.mockRestore();
    const concurrentReplays = await Promise.all([
      outbox.replayDeadLetter(first.id, { userId: operatorUserId, roles: ['OWNER'] }, 'OPERATOR_REVIEWED'),
      outbox.replayDeadLetter(first.id, { userId: operatorUserId, roles: ['OWNER'] }, 'OPERATOR_REVIEWED'),
    ]);
    expect(concurrentReplays.filter(Boolean)).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { action: 'OUTBOX_DEAD_LETTER_REPLAYED', entityId: first.id } })).toBe(1);
    const replayAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'OUTBOX_DEAD_LETTER_REPLAYED', entityId: first.id } });
    expect(replayAudit).toMatchObject({ actorUserId: operatorUserId, actorRoles: ['OWNER'], entity: 'outbox_event' });
    expect(replayAudit.data).toMatchObject({ reasonCode: 'OPERATOR_REVIEWED', eventType: 'test.event.created', aggregateId });

    const replayClaims = await outbox.claimBatch('replay-worker', 100, 60);
    const replayClaim = replayClaims.find((item) => item.id === first.id);
    expect(replayClaim?.id).toBe(first.id);
    if (!replayClaim) throw new Error('Expected replayed event to be claimable');
    expect(replayClaim.attempts).toBe(1);
    await expect(outbox.markDelivered(first.id, replayClaim.leaseToken)).resolves.toBe(true);

    const afterReplay = await outbox.claimBatch('after-replay-worker', 100, 60);
    expect(afterReplay.map((item) => item.id)).toContain(second.id);
  });

});
