import { OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxDispatcherService } from './outbox-dispatcher.service';
import type { ClaimedOutboxEvent, OutboxService } from './outbox.service';

const event = {
  id: '00000000-0000-4000-8000-000000000001', eventType: 'member.created', schemaVersion: 1,
  occurredAt: new Date('2026-12-08T00:00:00.000Z'), aggregateType: 'member',
  aggregateId: '00000000-0000-4000-8000-000000000002', aggregateVersion: 1,
  branchId: null, currency: null, payload: { memberId: '00000000-0000-4000-8000-000000000002' },
  attempts: 1, leaseToken: 'worker:lease-token', leaseExpiresAt: new Date(Date.now() + 60_000),
} as ClaimedOutboxEvent;

describe('OutboxConsumerRegistry', () => {
  it('registers only valid, unique event consumers', () => {
    const registry = new OutboxConsumerRegistry();
    const handle = jest.fn().mockResolvedValue(undefined);
    registry.register({ eventType: 'member.created', consumerName: 'member-projection', handle });
    expect(registry.getEventTypes()).toEqual(['member.created']);
    expect(registry.get('member.created')?.consumerName).toBe('member-projection');
    expect(() => registry.register({ eventType: 'member.created', consumerName: 'duplicate', handle })).toThrow('already registered');
    expect(() => registry.register({ eventType: 'MEMBER_CREATED', consumerName: 'invalid', handle })).toThrow('Invalid namespaced');
  });
});

describe('OutboxDispatcherService', () => {
  it('does not claim events when no consumer adapters are registered', async () => {
    const outbox = { claimBatch: jest.fn() } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcherService(outbox, new OutboxConsumerRegistry());
    await expect(dispatcher.runOnce('worker-empty')).resolves.toEqual({ claimed: 0, delivered: 0, failed: 0, stale: 0 });
    expect(outbox.claimBatch).not.toHaveBeenCalled();
  });

  it('claims only registered event types and acknowledges a successful consumer', async () => {
    const handle = jest.fn().mockResolvedValue(undefined);
    const registry = new OutboxConsumerRegistry();
    registry.register({ eventType: 'member.created', consumerName: 'member-projection', handle });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event]), markDelivered: jest.fn().mockResolvedValue(true), markFailed: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcherService(outbox, registry);
    await expect(dispatcher.runOnce('worker-a', { batchSize: 10, leaseSeconds: 45, concurrency: 2 }))
      .resolves.toEqual({ claimed: 1, delivered: 1, failed: 0, stale: 0 });
    expect(outbox.claimBatch).toHaveBeenCalledWith('worker-a', 10, 45, ['member.created']);
    expect(handle).toHaveBeenCalledWith(event);
    expect(outbox.markDelivered).toHaveBeenCalledWith(event.id, event.leaseToken);
    expect(outbox.markFailed).not.toHaveBeenCalled();
  });

  it('records consumer failures through the fenced retry path', async () => {
    const handle = jest.fn().mockRejectedValue(new Error('provider unavailable'));
    const registry = new OutboxConsumerRegistry();
    registry.register({ eventType: 'member.created', consumerName: 'member-projection', handle });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event]), markDelivered: jest.fn(),
      markFailed: jest.fn().mockResolvedValue('PENDING'),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcherService(outbox, registry);
    await expect(dispatcher.runOnce('worker-b')).resolves.toEqual({ claimed: 1, delivered: 0, failed: 1, stale: 0 });
    expect(outbox.markFailed).toHaveBeenCalledWith(event.id, event.leaseToken, expect.any(Error));
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('counts an expired lease as stale instead of acknowledging delivery', async () => {
    const handle = jest.fn().mockResolvedValue(undefined);
    const registry = new OutboxConsumerRegistry();
    registry.register({ eventType: 'member.created', consumerName: 'member-projection', handle });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event]), markDelivered: jest.fn().mockResolvedValue(false), markFailed: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcherService(outbox, registry);
    await expect(dispatcher.runOnce('worker-c')).resolves.toEqual({ claimed: 1, delivered: 0, failed: 0, stale: 1 });
  });
});
