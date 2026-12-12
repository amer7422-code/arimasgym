import { OutboxConsumerRegistry, type OutboxConsumer } from './outbox-consumer.registry';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import type { ClaimedOutboxEvent, OutboxService } from './outbox.service';

const event: ClaimedOutboxEvent = {
  id: 'event-1',
  eventType: 'member.created',
  schemaVersion: 1,
  occurredAt: new Date(),
  aggregateType: 'member',
  aggregateId: '00000000-0000-4000-8000-000000000001',
  aggregateVersion: 1,
  branchId: null,
  currency: null,
  payload: { memberId: '00000000-0000-4000-8000-000000000001' },
  attempts: 1,
  leaseToken: 'worker:lease',
  leaseExpiresAt: new Date(Date.now() + 60_000),
};

describe('OutboxDispatcher', () => {
  it('does not claim any events when no consumers are registered', async () => {
    const outbox = { claimBatch: jest.fn() } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, new OutboxConsumerRegistry([]));

    await expect(dispatcher.runOnce()).resolves.toBe(0);
    expect(outbox.claimBatch).not.toHaveBeenCalled();
  });

  it('claims only event types supported by registered consumers and acknowledges success', async () => {
    const handle = jest.fn().mockResolvedValue(undefined);
    const consumer: OutboxConsumer = { eventTypes: ['member.created'], handle };
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event]),
      markDelivered: jest.fn().mockResolvedValue(true),
      markFailed: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, new OutboxConsumerRegistry([consumer]));

    await expect(dispatcher.runOnce()).resolves.toBe(1);
    expect(outbox.claimBatch).toHaveBeenCalledWith(expect.any(String), 1, 300, ['member.created']);
    expect(handle).toHaveBeenCalledWith(event);
    expect(outbox.markDelivered).toHaveBeenCalledWith(event.id, event.leaseToken);
    expect(outbox.markFailed).not.toHaveBeenCalled();
  });

  it('schedules retry/dead-letter transition on consumer failure', async () => {
    const handle = jest.fn().mockRejectedValue(new Error('provider unavailable'));
    const consumer: OutboxConsumer = { eventTypes: ['member.created'], handle };
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event]),
      markDelivered: jest.fn(),
      markFailed: jest.fn().mockResolvedValue('PENDING'),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, new OutboxConsumerRegistry([consumer]));

    await expect(dispatcher.runOnce()).resolves.toBe(1);
    expect(outbox.markFailed).toHaveBeenCalledWith(event.id, event.leaseToken, expect.any(Error));
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });
});
