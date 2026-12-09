import { OutboxDispatcher } from './outbox.dispatcher';
import type { ClaimedOutboxEvent, OutboxService } from './outbox.service';
import { OutboxHandlerRegistry } from './outbox-handler.registry';

const event = (eventType = 'member.created', schemaVersion = 1): ClaimedOutboxEvent => ({
  id: 'event-1', eventType, schemaVersion, occurredAt: new Date(),
  aggregateType: 'member', aggregateId: 'member-1', aggregateVersion: 1,
  branchId: 'branch-1', currency: null, payload: { memberId: 'member-1' },
  attempts: 1, leaseToken: 'worker:lease', leaseExpiresAt: new Date(Date.now() + 60_000),
});

describe('OutboxDispatcher', () => {
  it('does not claim or acknowledge events when no consumer is registered', async () => {
    const outbox = { claimBatch: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn() } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, new OutboxHandlerRegistry());
    await expect(dispatcher.dispatchOnce('worker-a')).resolves.toEqual({
      claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0,
    });
    expect(outbox.claimBatch).not.toHaveBeenCalled();
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('claims only event types with registered handlers and acknowledges provider success', async () => {
    const handlers = new OutboxHandlerRegistry();
    const handle = jest.fn().mockResolvedValue(undefined);
    handlers.register('member.created', { handle });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event()]),
      markDelivered: jest.fn().mockResolvedValue(true),
      markFailed: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a', 10, 30)).resolves.toMatchObject({
      claimed: 1, delivered: 1, failed: 0, leaseLost: 0,
    });
    expect(outbox.claimBatch).toHaveBeenCalledWith('worker-a', 10, 30, ['member.created']);
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ id: 'event-1' }));
    expect(outbox.markDelivered).toHaveBeenCalledWith('event-1', 'worker:lease');
  });

  it('records handler failures for retry and does not acknowledge them', async () => {
    const handlers = new OutboxHandlerRegistry();
    handlers.register('member.created', { handle: jest.fn().mockRejectedValue(new Error('provider down')) });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event()]),
      markDelivered: jest.fn(),
      markFailed: jest.fn().mockResolvedValue('PENDING'),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a')).resolves.toMatchObject({ failed: 1, delivered: 0 });
    expect(outbox.markFailed).toHaveBeenCalledWith('event-1', 'worker:lease', expect.any(Error));
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('rejects unsupported schema versions through the retry path', async () => {
    const handlers = new OutboxHandlerRegistry();
    const handle = jest.fn();
    handlers.register('member.created', { handle });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event('member.created', 2)]),
      markDelivered: jest.fn(),
      markFailed: jest.fn().mockResolvedValue('PENDING'),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a')).resolves.toMatchObject({ failed: 1 });
    expect(handle).not.toHaveBeenCalled();
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('rejects duplicate registrations', () => {
    const registry = new OutboxHandlerRegistry();
    const handler = { handle: jest.fn() };
    registry.register('member.created', handler);
    expect(() => registry.register('member.created', handler)).toThrow('already registered');
  });
});
