import { OutboxService } from './outbox.service';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';

const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;

describe('OutboxService contract safety', () => {
  const service = new OutboxService({} as PrismaService, audit);
  it('rejects direct-contact and credential fields before database writes', async () => {
    const tx = { $queryRawUnsafe: jest.fn(), outboxEvent: { findFirst: jest.fn(), create: jest.fn() } };
    await expect(service.append(tx as never, {
      eventType: 'member.created', aggregateType: 'member',
      aggregateId: '00000000-0000-4000-8000-000000000001',
      payload: { memberId: 'id', phone: '+249900000000' },
    })).rejects.toThrow('Sensitive event field is prohibited');
    expect(tx.$queryRawUnsafe).not.toHaveBeenCalled();
    expect(tx.outboxEvent.create).not.toHaveBeenCalled();
  });
  it('rejects non-namespaced event types', async () => {
    const tx = { $executeRawUnsafe: jest.fn(), outboxEvent: { findFirst: jest.fn(), create: jest.fn() } };
    await expect(service.append(tx as never, {
      eventType: 'MEMBER_CREATED', aggregateType: 'member',
      aggregateId: '00000000-0000-4000-8000-000000000001', payload: { memberId: 'id' },
    })).rejects.toThrow('Invalid namespaced event type');
  });
  it('allocates the next aggregate version and writes through the caller transaction', async () => {
    const create = jest.fn().mockResolvedValue({});
    const tx = {
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ pg_advisory_xact_lock: null }]),
      outboxEvent: { findFirst: jest.fn().mockResolvedValue({ aggregateVersion: 4 }), create },
    };
    const result = await service.append(tx as never, {
      eventType: 'member.created', aggregateType: 'member',
      aggregateId: '00000000-0000-4000-8000-000000000001',
      branchId: '00000000-0000-4000-8000-000000000002',
      payload: { memberId: '00000000-0000-4000-8000-000000000001', memberNo: 7 },
    });
    expect(result.aggregateVersion).toBe(5);
    expect(tx.$queryRawUnsafe).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ aggregateVersion: 5, eventType: 'member.created' }) }));
  });
  it('rejects invalid currency codes', async () => {
    const tx = { $executeRawUnsafe: jest.fn(), outboxEvent: { findFirst: jest.fn(), create: jest.fn() } };
    await expect(service.append(tx as never, {
      eventType: 'finance.payment.collected', aggregateType: 'payment',
      aggregateId: '00000000-0000-4000-8000-000000000001', currency: 'usdollars',
      payload: { paymentId: 'id' },
    })).rejects.toThrow('currency must be an ISO 4217 code');
  });
});

describe('OutboxService lease fencing', () => {
  it('refuses to acknowledge an event after its lease expires', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const service = new OutboxService({ outboxEvent: { updateMany } } as unknown as PrismaService, audit);
    const delivered = await service.markDelivered('event-id', 'worker:lease-token');
    expect(delivered).toBe(false);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'event-id',
        status: 'PROCESSING',
        lockedBy: 'worker:lease-token',
        leaseExpiresAt: expect.objectContaining({ gt: expect.any(Date) }),
      }),
    }));
  });

  it('moves unsupported schema events directly to dead letter without retry scheduling', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const service = new OutboxService({ outboxEvent: { updateMany } } as unknown as PrismaService, audit);
    await expect(service.markDeadLetter('event-id', 'worker:lease-token', 'UNSUPPORTED_SCHEMA_VERSION')).resolves.toBe(true);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'event-id', status: 'PROCESSING', lockedBy: 'worker:lease-token' }),
      data: expect.objectContaining({ status: 'DEAD_LETTER', lastError: 'UnsupportedSchemaVersion: manual review required' }),
    }));
  });

  it('does not dead-letter an event after its lease is stale', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const service = new OutboxService({ outboxEvent: { updateMany } } as unknown as PrismaService, audit);
    await expect(service.markDeadLetter('event-id', 'stale:lease', 'UNSUPPORTED_SCHEMA_VERSION')).resolves.toBe(false);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ leaseExpiresAt: expect.objectContaining({ gt: expect.any(Date) }) }),
    }));
  });

  it('does not schedule a retry when the worker lease is stale', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const updateMany = jest.fn();
    const service = new OutboxService({
      outboxEvent: { findFirst, updateMany },
    } as unknown as PrismaService, audit);
    await expect(service.markFailed('event-id', 'old-worker:token', new Error('late')))
      .resolves.toBeNull();
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        leaseExpiresAt: expect.objectContaining({ gt: expect.any(Date) }),
      }),
    }));
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe('OutboxService aggregate ordering', () => {
  it('does not claim a later aggregate version while any earlier event is not delivered', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = { $queryRawUnsafe: queryRaw, outboxEvent: { updateMany } };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new OutboxService(prisma as unknown as PrismaService, audit);

    await service.claimBatch('worker-order-test', 10, 60);

    const sql = queryRaw.mock.calls[0][0] as string;
    expect(sql).toContain('NOT EXISTS');
    expect(sql).toContain('prior.aggregate_type = event.aggregate_type');
    expect(sql).toContain('prior.aggregate_id = event.aggregate_id');
    expect(sql).toContain('prior.aggregate_version < event.aggregate_version');
    expect(sql).toContain("prior.status <> 'DELIVERED'");
    expect(sql).toContain('FOR UPDATE OF event SKIP LOCKED');
  });
});


describe('OutboxService consumer-scoped claims', () => {
  it('does not claim anything when the worker has no registered event types', async () => {
    const transaction = jest.fn();
    const service = new OutboxService({ $transaction: transaction } as unknown as PrismaService, audit);
    await expect(service.claimBatch('idle-worker', 10, 30, [])).resolves.toEqual([]);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('filters PostgreSQL claims to explicitly registered event types', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const tx = {
      $queryRawUnsafe: queryRaw,
      outboxEvent: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new OutboxService(prisma as unknown as PrismaService, audit);
    await service.claimBatch('registered-worker', 10, 30, ['member.created']);

    expect(queryRaw.mock.calls[0][0]).toContain('event.event_type = ANY($4::text[])');
    expect(queryRaw.mock.calls[0][4]).toEqual(['member.created']);
    expect(tx.outboxEvent.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ eventType: { in: ['member.created'] } }),
    }));
  });

  it('rejects invalid event-type filters before opening a transaction', async () => {
    const transaction = jest.fn();
    const service = new OutboxService({ $transaction: transaction } as unknown as PrismaService, audit);
    await expect(service.claimBatch('invalid-filter-worker', 10, 30, ['MEMBER_CREATED']))
      .rejects.toThrow('Invalid event type filter');
    expect(transaction).not.toHaveBeenCalled();
  });
});
