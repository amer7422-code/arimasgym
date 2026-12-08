import { NotificationConsumerService } from './notification-consumer.service';
import type { OutboxService } from '../events/outbox.service';

const eventId = '10000000-0000-4000-8000-000000000001';
const memberId = '20000000-0000-4000-8000-000000000002';
const userId = '30000000-0000-4000-8000-000000000003';
const branchId = '40000000-0000-4000-8000-000000000004';
const entityId = '50000000-0000-4000-8000-000000000005';
const invoiceId = '60000000-0000-4000-8000-000000000006';

function setup(
  event: Record<string, unknown>,
  member: Record<string, unknown> | null,
  preference: { enabled: boolean } | null = null,
  invoice: { memberId: string; branchId: string } | null = null,
) {
  const create = jest.fn().mockResolvedValue({});
  const tx = {
    outboxEvent: { findUnique: jest.fn().mockResolvedValue(event) },
    member: { findUnique: jest.fn().mockResolvedValue(member) },
    invoice: { findUnique: jest.fn().mockResolvedValue(invoice) },
    notificationPreference: { findUnique: jest.fn().mockResolvedValue(preference) },
    notification: { create },
  };
  const processOnce = jest.fn(async (_name: string, _id: string, handler: (client: never) => Promise<unknown>) => ({
    duplicate: false, result: await handler(tx as never),
  }));
  const service = new NotificationConsumerService({ processOnce } as unknown as OutboxService);
  return { service, processOnce, create, tx };
}

describe('NotificationConsumerService', () => {
  it('creates an immutable Arabic snapshot and MEMBER recipient for an allowlisted subscription event', async () => {
    const { service, processOnce, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: entityId, payload: { memberId, branchId, subscriptionId: entityId },
    }, { userId, status: 'ACTIVE', homeBranchId: branchId });
    const result = await service.processEvent(eventId);
    expect(processOnce).toHaveBeenCalledWith('notification-inbox.v1', eventId, expect.any(Function));
    expect(result.result).toEqual({ status: 'created' });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      sourceEventId: eventId, notificationType: 'membership.subscription.sold',
      category: 'MEMBERSHIP', locale: 'ar', entityType: 'subscription', entityId,
      recipients: { create: { userId, audience: 'MEMBER', branchId } },
    }) }));
  });

  it.each([
    ['membership.subscription.frozen', 'subscriptionId', 'subscription', 'MEMBERSHIP'],
    ['membership.subscription.unfrozen', 'subscriptionId', 'subscription', 'MEMBERSHIP'],
    ['membership.subscription.cancelled', 'subscriptionId', 'subscription', 'MEMBERSHIP'],
    ['finance.payment.collected', 'paymentId', 'payment', 'FINANCE'],
    ['finance.payment.refunded', 'refundPaymentId', 'payment', 'FINANCE'],
    ['finance.invoice.issued', 'invoiceId', 'invoice', 'FINANCE'],
  ])('resolves the correct entity for %s using its event-catalog payload field', async (eventType, payloadField, entityType, category) => {
    const payload = { memberId, branchId, [payloadField]: entityId };
    const { service, create } = setup({
      id: eventId, eventType, branchId, aggregateId: entityId, payload,
    }, { userId, status: 'ACTIVE', homeBranchId: branchId });
    const result = await service.processEvent(eventId);
    expect(result.result).toEqual({ status: 'created' });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      entityType, entityId, category,
    }) }));
  });

  it('resolves credit-note ownership and branch from the referenced invoice', async () => {
    const creditNoteId = '70000000-0000-4000-8000-000000000007';
    const { service, create, tx } = setup({
      id: eventId, eventType: 'finance.credit_note.issued', branchId: null,
      aggregateId: creditNoteId, payload: { creditNoteId, invoiceId },
    }, { userId, status: 'ACTIVE', homeBranchId: branchId }, null, { memberId, branchId });
    const result = await service.processEvent(eventId);
    expect(result.result).toEqual({ status: 'created' });
    expect(tx.invoice.findUnique).toHaveBeenCalledWith({
      where: { id: invoiceId }, select: { memberId: true, branchId: true },
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      entityType: 'credit_note', entityId: creditNoteId, branchId,
      recipients: { create: { userId, audience: 'MEMBER', branchId } },
    }) }));
  });

  it('marks unknown event types as ignored without creating notifications', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'system.unknown', branchId, aggregateId: entityId, payload: {},
    }, null);
    const result = await service.processEvent(eventId);
    expect(result.result).toEqual({ status: 'ignored' });
    expect(create).not.toHaveBeenCalled();
  });

  it('keeps events retryable when a member has not linked an app user yet', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: entityId, payload: { memberId, branchId, subscriptionId: entityId },
    }, { userId: null, status: 'ACTIVE', homeBranchId: branchId });
    await expect(service.processEvent(eventId)).rejects.toThrow('Member account is not linked yet');
    expect(create).not.toHaveBeenCalled();
  });

  it('honors a disabled IN_APP category preference without writing a recipient', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: entityId, payload: { memberId, branchId, subscriptionId: entityId },
    }, { userId, status: 'ACTIVE', homeBranchId: branchId }, { enabled: false });
    const result = await service.processEvent(eventId);
    expect(result.result).toEqual({ status: 'suppressed' });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects malformed event identifiers rather than creating a partial notification', async () => {
    const { service, create } = setup({
      id: eventId, eventType: 'membership.subscription.sold', branchId,
      aggregateId: entityId, payload: { memberId: 'not-a-uuid', branchId, subscriptionId: entityId },
    }, { userId, status: 'ACTIVE', homeBranchId: branchId });
    await expect(service.processEvent(eventId)).rejects.toThrow('Invalid notification event field: memberId');
    expect(create).not.toHaveBeenCalled();
  });
});
