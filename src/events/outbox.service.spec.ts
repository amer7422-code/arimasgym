import { OutboxService } from './outbox.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('OutboxService contract safety', () => {
  const service = new OutboxService({} as PrismaService);
  it('rejects direct-contact and credential fields before database writes', async () => {
    const tx = { $executeRawUnsafe: jest.fn(), outboxEvent: { findFirst: jest.fn(), create: jest.fn() } };
    await expect(service.append(tx as never, {
      eventType: 'member.created', aggregateType: 'member',
      aggregateId: '00000000-0000-4000-8000-000000000001',
      payload: { memberId: 'id', phone: '+249900000000' },
    })).rejects.toThrow('Sensitive event field is prohibited');
    expect(tx.$executeRawUnsafe).not.toHaveBeenCalled();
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
