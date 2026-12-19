import { MemberSubscriptionSoldHandler, MEMBER_SUBSCRIPTION_SOLD_CONSUMER, MEMBER_SUBSCRIPTION_SOLD_EVENT } from './member-subscription-sold.handler';
import { OutboxHandlerRegistry, OutboxPermanentError } from '../events/outbox-handler.registry';
import type { OutboxService, ClaimedOutboxEvent } from '../events/outbox.service';

const memberId = '00000000-0000-4000-8000-000000000001';
const subscriptionId = '00000000-0000-4000-8000-000000000002';
const branchId = '00000000-0000-4000-8000-000000000003';
const eventId = '00000000-0000-4000-8000-000000000004';

function sourceEvent(overrides: Partial<ClaimedOutboxEvent> = {}): ClaimedOutboxEvent {
  return {
    id: eventId,
    eventType: MEMBER_SUBSCRIPTION_SOLD_EVENT,
    schemaVersion: 1,
    occurredAt: new Date('2026-12-10T10:00:00.000Z'),
    aggregateType: 'subscription',
    aggregateId: subscriptionId,
    aggregateVersion: 1,
    branchId,
    currency: 'SDG',
    payload: { subscriptionId, memberId, branchId, invoiceId: null, amount: '0.00', currency: 'SDG' },
    attempts: 1,
    leaseToken: 'worker:lease',
    leaseExpiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  };
}

describe('MemberSubscriptionSoldHandler', () => {
  it('registers only the approved subscription-sold event', () => {
    const registry = new OutboxHandlerRegistry();
    const handler = new MemberSubscriptionSoldHandler({} as OutboxService, registry);
    handler.onModuleInit();
    expect(registry.eventTypes()).toEqual([MEMBER_SUBSCRIPTION_SOLD_EVENT]);
    expect(registry.get(MEMBER_SUBSCRIPTION_SOLD_EVENT)).toBe(handler);
  });

  it('writes a minimal Member-owned notification inside ConsumerInbox.processOnce', async () => {
    const tx = {
      featureActivation: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue({ activatedAt: new Date('2026-12-01T00:00:00.000Z') }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      consumerInbox: { update: jest.fn().mockResolvedValue({}) },
      member: { findUnique: jest.fn().mockResolvedValue({ id: memberId }) },
      memberNotification: { create: jest.fn().mockResolvedValue({}) },
    };
    const processOnce = jest.fn(async (_name: string, _eventId: string, callback: (tx: unknown) => Promise<void>) => {
      await callback(tx);
      return { duplicate: false };
    });
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );
    await handler.handle(sourceEvent());
    expect(processOnce).toHaveBeenCalledWith(MEMBER_SUBSCRIPTION_SOLD_CONSUMER, eventId, expect.any(Function));
    expect(tx.featureActivation.createMany).toHaveBeenCalledWith({
      data: [{ key: 'NOT-002', activatedAt: expect.any(Date) }],
      skipDuplicates: true,
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'MEMBER_NOTIFICATIONS_ACTIVATED',
        entity: 'feature_activation',
        entityId: 'NOT-002',
        actorRoles: ['SYSTEM'],
        data: {
          consumerName: MEMBER_SUBSCRIPTION_SOLD_CONSUMER,
          activatedAt: '2026-12-01T00:00:00.000Z',
          cutoffField: 'OutboxEvent.occurredAt',
        },
      },
    });
    expect(tx.member.findUnique).toHaveBeenCalledWith({ where: { id: memberId }, select: { id: true } });
    expect(tx.memberNotification.create).toHaveBeenCalledWith({
      data: {
        memberId,
        sourceEventId: eventId,
        category: 'MEMBERSHIP',
        contentKey: MEMBER_SUBSCRIPTION_SOLD_EVENT,
        branchId,
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
      },
    });
  });

  it('marks pre-activation events as skipped in ConsumerInbox without creating a notice', async () => {
    const tx = {
      featureActivation: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUnique: jest.fn().mockResolvedValue({ activatedAt: new Date('2026-12-11T00:00:00.000Z') }),
      },
      auditLog: { create: jest.fn() },
      consumerInbox: { update: jest.fn().mockResolvedValue({}) },
      member: { findUnique: jest.fn() },
      memberNotification: { create: jest.fn() },
    };
    const processOnce = jest.fn(async (_name: string, _eventId: string, callback: (tx: unknown) => Promise<void>) => {
      await callback(tx);
      return { duplicate: false };
    });
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );

    await handler.handle(sourceEvent({ occurredAt: new Date('2026-12-10T23:59:59.999Z') }));

    expect(tx.consumerInbox.update).toHaveBeenCalledWith({
      where: {
        consumerName_eventId: {
          consumerName: MEMBER_SUBSCRIPTION_SOLD_CONSUMER,
          eventId,
        },
      },
      data: { outcome: 'SKIPPED' },
    });
    expect(tx.member.findUnique).not.toHaveBeenCalled();
    expect(tx.memberNotification.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('treats a previously processed source event as a successful no-op', async () => {
    const processOnce = jest.fn().mockResolvedValue({ duplicate: true });
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );
    await expect(handler.handle(sourceEvent())).resolves.toBeUndefined();
    expect(processOnce).toHaveBeenCalledTimes(1);
  });

  it('classifies malformed payloads as permanent contract failures', async () => {
    const processOnce = jest.fn();
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );
    await expect(handler.handle(sourceEvent({ payload: { memberId: 'not-a-uuid' } })))
      .rejects.toBeInstanceOf(OutboxPermanentError);
    await expect(handler.handle(sourceEvent({ payload: { memberId: 'not-a-uuid' } })))
      .rejects.toMatchObject({ code: 'InvalidSubscriptionSoldPayload' });
    expect(processOnce).not.toHaveBeenCalled();
  });

  it('dead-letters a source event whose Member recipient no longer resolves', async () => {
    const tx = {
      featureActivation: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUnique: jest.fn().mockResolvedValue({ activatedAt: new Date('2026-12-01T00:00:00.000Z') }),
      },
      auditLog: { create: jest.fn() },
      consumerInbox: { update: jest.fn() },
      member: { findUnique: jest.fn().mockResolvedValue(null) },
      memberNotification: { create: jest.fn() },
    };
    const processOnce = jest.fn(async (_name: string, _eventId: string, callback: (tx: unknown) => Promise<void>) => {
      await callback(tx);
      return { duplicate: false };
    });
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );
    await expect(handler.handle(sourceEvent())).rejects.toMatchObject({
      code: 'NotificationMemberMissing',
    });
    expect(tx.memberNotification.create).not.toHaveBeenCalled();
  });

  it('rejects a source envelope whose currency differs from the validated payload', async () => {
    const processOnce = jest.fn();
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );
    await expect(handler.handle(sourceEvent({ currency: 'USD' }))).rejects.toMatchObject({
      code: 'InvalidSubscriptionSoldEnvelope',
    });
    expect(processOnce).not.toHaveBeenCalled();
  });

  it('rejects mismatched aggregate identity as a permanent envelope failure', async () => {
    const processOnce = jest.fn();
    const handler = new MemberSubscriptionSoldHandler(
      { processOnce } as unknown as OutboxService,
      new OutboxHandlerRegistry(),
    );
    await expect(handler.handle(sourceEvent({ aggregateId: branchId }))).rejects.toMatchObject({
      code: 'InvalidSubscriptionSoldEnvelope',
    });
    expect(processOnce).not.toHaveBeenCalled();
  });
});
