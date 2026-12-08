import { NotificationConsumerService } from './notification-consumer.service';
import type { OutboxService } from '../events/outbox.service';
import type { PrismaService } from '../prisma/prisma.service';

const eventId = '10000000-0000-4000-8000-000000000001';
const memberId = '20000000-0000-4000-8000-000000000002';
const userId = '30000000-0000-4000-8000-000000000003';
const branchId = '40000000-0000-4000-8000-000000000004';
const subscriptionId = '50000000-0000-4000-8000-000000000005';

function setup(event: Record<string, unknown>, member: Record<string, unknown> | null, preference: { enabled: boolean } | null = null) {
  const create = jest.fn().mockResolvedValue({});
  const tx = {
    outboxEvent: { findUnique: jest.fn().mockResolvedValue(event) },
    member: { findUnique: jest.fn().mockResolvedValue(member) },
    notificationPreference: { findUnique: jest.fn().mockResolvedValue(preference) },
    notification: { create },
  };
  const processOnce = jest.fn(async (_name: string, _id: string, handler: (client: never) => Promise<unknown>) => ({
    duplicate: false, result: await handler(tx as never),
  }));
  const service = new NotificationConsumerService({} as PrismaService, { processOnce } as unknown as OutboxService);
  return { service, processOnce, create, tx };
}

describe('NotificationConsumerService', () => {
  it('creates an immutable Arabic snapshot and MEMBER recipient for an allowlisted subscription event', async () => {
    const { service, processOnce, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: subscriptionId, payload: { memberId, branchId, subscriptionId },
    }, { userId, status: 'ACTIVE', homeBranchId: branchId });
    const result = await service.processEvent(eventId);
    expect(processOnce).toHaveBeenCalledWith('notification-inbox.v1', eventId, expect.any(Function));
    expect(result.result).toEqual({ status: 'created' });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      sourceEventId: eventId, notificationType: 'membership.subscription.sold',
      category: 'MEMBERSHIP', locale: 'ar', entityType: 'subscription', entityId: subscriptionId,
      recipients: { create: { userId, audience: 'MEMBER', branchId } },
    }) }));
  });

  it('marks unknown event types as ignored without creating notifications', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'system.unknown', branchId, aggregateId: subscriptionId, payload: {},
    }, null);
    const result = await service.processEvent(eventId);
    expect(result.result).toEqual({ status: 'ignored' });
    expect(create).not.toHaveBeenCalled();
  });

  it('keeps events retryable when a member has not linked an app user yet', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: subscriptionId, payload: { memberId, branchId, subscriptionId },
    }, { userId: null, status: 'ACTIVE', homeBranchId: branchId });
    await expect(service.processEvent(eventId)).rejects.toThrow('Member account is not linked yet');
    expect(create).not.toHaveBeenCalled();
  });

  it('honors a disabled IN_APP category preference without writing a recipient', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: subscriptionId, payload: { memberId, branchId, subscriptionId },
    }, { userId, status: 'ACTIVE', homeBranchId: branchId }, { enabled: false });
    const result = await service.processEvent(eventId);
    expect(result.result).toEqual({ status: 'suppressed' });
    expect(create).not.toHaveBeenCalled();
  });
});
