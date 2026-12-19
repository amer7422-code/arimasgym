import { OutboxDispatcher } from './outbox.dispatcher';
import type { ClaimedOutboxEvent, OutboxService } from './outbox.service';
import { OutboxHandlerRegistry, OutboxPermanentError } from './outbox-handler.registry';

const event = (eventType = 'member.created', schemaVersion = 1): ClaimedOutboxEvent => ({
  id: 'event-1', eventType, schemaVersion, occurredAt: new Date(),
  aggregateType: 'member', aggregateId: 'member-1', aggregateVersion: 1,
  branchId: 'branch-1', currency: null, payload: { memberId: 'member-1' },
  attempts: 1, leaseToken: 'worker:lease', leaseExpiresAt: new Date(Date.now() + 60_000),
});

describe('OutboxDispatcher', () => {
  it('does not claim or acknowledge events when no consumer is registered', async () => {
    const outbox = { claimBatch: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn(), markDeadLetter: jest.fn() } as unknown as OutboxService;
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

    await expect(dispatcher.dispatchOnce('worker-a', 10, 30, 10)).resolves.toMatchObject({
      claimed: 1, delivered: 1, failed: 0, leaseLost: 0,
    });
    expect(outbox.claimBatch).toHaveBeenCalledWith('worker-a', 10, 30, ['member.created']);
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ id: 'event-1' }));
    expect(outbox.markDelivered).toHaveBeenCalledWith('event-1', 'worker:lease');
  });

  it('dispatches independently registered consumers only when explicitly enabled', async () => {
    const handlers = new OutboxHandlerRegistry();
    const order: string[] = [];
    handlers.register('membership.subscription.sold', { handle: async () => { order.push('existing-primary'); } });
    handlers.registerConsumer('membership.subscription.sold', 'member-in-app-subscription-sold-v1', {
      handle: async () => { order.push('member-notification'); },
    });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event('membership.subscription.sold')]),
      markDelivered: jest.fn().mockResolvedValue(true),
      markFailed: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await dispatcher.dispatchOnce('worker-a', 10, 30, 1, ['membership.subscription.sold']);
    expect(order).toEqual(['existing-primary']);
    order.length = 0;
    await dispatcher.dispatchOnce('worker-b', 10, 30, 1, ['membership.subscription.sold'], true);
    expect(order).toEqual(['existing-primary', 'member-notification']);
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

  it('dead-letters permanent notification contract failures without retrying', async () => {
    const handlers = new OutboxHandlerRegistry();
    handlers.register('member.created', { handle: jest.fn().mockRejectedValue(new OutboxPermanentError('InvalidRecipient')) });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event()]),
      markDelivered: jest.fn(),
      markFailed: jest.fn(),
      markDeadLetter: jest.fn().mockResolvedValue(true),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a')).resolves.toMatchObject({
      claimed: 1, delivered: 0, failed: 1, unsupported: 1,
    });
    expect(outbox.markDeadLetter).toHaveBeenCalledWith('event-1', 'worker:lease', 'InvalidRecipient');
    expect(outbox.markFailed).not.toHaveBeenCalled();
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('rejects unsupported schema versions directly to dead letter', async () => {
    const handlers = new OutboxHandlerRegistry();
    const handle = jest.fn();
    handlers.register('member.created', { handle });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event('member.created', 2)]),
      markDelivered: jest.fn(),
      markFailed: jest.fn(),
      markDeadLetter: jest.fn().mockResolvedValue(true),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a')).resolves.toMatchObject({ failed: 1, unsupported: 1 });
    expect(handle).not.toHaveBeenCalled();
    expect(outbox.markFailed).not.toHaveBeenCalled();
    expect(outbox.markDeadLetter).toHaveBeenCalledWith('event-1', 'worker:lease');
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('waits for every claimed event before surfacing a failed failure-state write', async () => {
    const handlers = new OutboxHandlerRegistry();
    let releaseSecond!: () => void;
    const secondWork = new Promise<void>((resolve) => { releaseSecond = resolve; });
    handlers.register('member.created', { handle: jest.fn().mockRejectedValue(new Error('handler failed')) });
    handlers.register('member.updated', { handle: jest.fn().mockImplementation(() => secondWork) });
    const first = event('member.created');
    const second = { ...event('member.updated'), id: 'event-2' };
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([first, second]),
      markDelivered: jest.fn().mockResolvedValue(true),
      markFailed: jest.fn().mockRejectedValue(new Error('database unavailable')),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    let settled = false;
    const dispatch = dispatcher.dispatchOnce('worker-a').finally(() => { settled = true; });
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);

    releaseSecond();
    await expect(dispatch).rejects.toThrow('database unavailable');
    expect(outbox.markDelivered).toHaveBeenCalledWith('event-2', second.leaseToken);
  });

  it('limits simultaneous handlers to the configured concurrency', async () => {
    const handlers = new OutboxHandlerRegistry();
    let active = 0;
    let maximumActive = 0;
    const handle = jest.fn(async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise<void>((resolve) => setImmediate(resolve));
      active -= 1;
    });
    handlers.register('member.created', { handle });
    const events = Array.from({ length: 2 }, (_, index) => ({
      ...event(),
      id: `event-${index + 1}`,
      aggregateId: `member-${index + 1}`,
    }));
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue(events),
      markDelivered: jest.fn().mockResolvedValue(true),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a', 100, 30, 2)).resolves.toMatchObject({
      claimed: 2, delivered: 2, failed: 0,
    });
    expect(outbox.claimBatch).toHaveBeenCalledWith('worker-a', 2, 30, ['member.created']);
    expect(handle).toHaveBeenCalledTimes(2);
    expect(maximumActive).toBe(2);
  });

  it('rejects invalid concurrency before claiming events', async () => {
    const outbox = { claimBatch: jest.fn() } as unknown as OutboxService;
    const handlers = new OutboxHandlerRegistry();
    handlers.register('member.created', { handle: jest.fn() });
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a', 10, 30, 0)).rejects.toThrow(
      'concurrency must be an integer between 1 and 25',
    );
    expect(outbox.claimBatch).not.toHaveBeenCalled();
  });

  it('continues the claimed batch after an infrastructure failure in one event', async () => {
    const handlers = new OutboxHandlerRegistry();
    handlers.register('member.created', {
      handle: jest.fn()
        .mockRejectedValueOnce(new Error('provider failed'))
        .mockResolvedValue(undefined),
    });
    const events = Array.from({ length: 2 }, (_, index) => ({
      ...event(),
      id: `event-${index + 1}`,
      aggregateId: `member-${index + 1}`,
    }));
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue(events),
      markFailed: jest.fn().mockRejectedValueOnce(new Error('database unavailable')),
      markDelivered: jest.fn().mockResolvedValue(true),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchOnce('worker-a', 10, 30, 2)).rejects.toThrow('database unavailable');
    expect(outbox.claimBatch).toHaveBeenCalledWith('worker-a', 2, 30, ['member.created']);
    expect(handlers.get('member.created')?.handle).toHaveBeenCalledTimes(2);
    expect(outbox.markDelivered).toHaveBeenCalledTimes(1);
  });

  it('keeps additional consumers out of legacy dispatch unless the dedicated worker opts in', async () => {
    const handlers = new OutboxHandlerRegistry();
    const primary = jest.fn().mockResolvedValue(undefined);
    const memberInbox = jest.fn().mockResolvedValue(undefined);
    handlers.register('membership.subscription.sold', { handle: primary });
    handlers.registerConsumer('membership.subscription.sold', 'member-in-app-subscription-sold-v1', { handle: memberInbox });
    const outbox = {
      claimBatch: jest.fn().mockResolvedValue([event('membership.subscription.sold')]),
      markDelivered: jest.fn().mockResolvedValue(true),
      markFailed: jest.fn(),
      markDeadLetter: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await dispatcher.dispatchOnce('legacy-web-worker');
    expect(primary).toHaveBeenCalledTimes(1);
    expect(memberInbox).not.toHaveBeenCalled();

    await dispatcher.dispatchOnce('dedicated-outbox-worker', 25, 60, 5, undefined, true);
    expect(primary).toHaveBeenCalledTimes(2);
    expect(memberInbox).toHaveBeenCalledTimes(1);
  });

  it('delivers an additional consumer independently after the primary event was globally delivered', async () => {
    const handlers = new OutboxHandlerRegistry();
    const primary = jest.fn().mockResolvedValue(undefined);
    const memberInbox = jest.fn().mockResolvedValue(undefined);
    handlers.register('membership.subscription.sold', { handle: primary });
    handlers.registerConsumer('membership.subscription.sold', 'member-in-app-subscription-sold-v1', { handle: memberInbox });
    const claimed = { ...event('membership.subscription.sold'), consumerLeaseToken: 'consumer:lease' };
    const outbox = {
      claimConsumerBatch: jest.fn().mockResolvedValue([claimed]),
      markConsumerDelivered: jest.fn().mockResolvedValue(true),
      markConsumerFailed: jest.fn(),
      markConsumerDeadLetter: jest.fn(),
      claimBatch: jest.fn(),
      markDelivered: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchAdditionalConsumersOnce('dedicated-worker', 10, 60, 2)).resolves.toEqual({
      claimed: 1, delivered: 1, failed: 0, leaseLost: 0, unsupported: 0,
    });
    expect(outbox.claimConsumerBatch).toHaveBeenCalledWith(
      'dedicated-worker', 'member-in-app-subscription-sold-v1', ['membership.subscription.sold'], 2, 60,
    );
    expect(memberInbox).toHaveBeenCalledWith(expect.objectContaining({ id: 'event-1' }));
    expect(primary).not.toHaveBeenCalled();
    expect(outbox.markConsumerDelivered).toHaveBeenCalledWith(
      'member-in-app-subscription-sold-v1', 'event-1', 'consumer:lease',
    );
    expect(outbox.claimBatch).not.toHaveBeenCalled();
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('retries a failed additional consumer without changing the primary delivery state', async () => {
    const handlers = new OutboxHandlerRegistry();
    const primary = jest.fn().mockResolvedValue(undefined);
    const memberInbox = jest.fn().mockRejectedValue(new Error('member database unavailable'));
    handlers.register('membership.subscription.sold', { handle: primary });
    handlers.registerConsumer('membership.subscription.sold', 'member-in-app-subscription-sold-v1', { handle: memberInbox });
    const claimed = { ...event('membership.subscription.sold'), consumerLeaseToken: 'consumer:lease' };
    const outbox = {
      claimConsumerBatch: jest.fn().mockResolvedValue([claimed]),
      markConsumerFailed: jest.fn().mockResolvedValue(true),
      markConsumerDelivered: jest.fn(),
      markConsumerDeadLetter: jest.fn(),
      markFailed: jest.fn(),
      markDelivered: jest.fn(),
    } as unknown as OutboxService;
    const dispatcher = new OutboxDispatcher(outbox, handlers);

    await expect(dispatcher.dispatchAdditionalConsumersOnce('dedicated-worker')).resolves.toMatchObject({
      claimed: 1, delivered: 0, failed: 1, leaseLost: 0,
    });
    expect(outbox.markConsumerFailed).toHaveBeenCalledWith(
      'member-in-app-subscription-sold-v1', 'event-1', 'consumer:lease', expect.any(Error),
    );
    expect(primary).not.toHaveBeenCalled();
    expect(outbox.markFailed).not.toHaveBeenCalled();
    expect(outbox.markDelivered).not.toHaveBeenCalled();
  });

  it('rejects duplicate registrations', () => {
    const registry = new OutboxHandlerRegistry();
    const handler = { handle: jest.fn() };
    registry.register('member.created', handler);
    expect(() => registry.register('member.created', handler)).toThrow('already registered');
  });

  it('runs independent consumers sequentially for an event already handled by another module', async () => {
    const registry = new OutboxHandlerRegistry();
    const order: string[] = [];
    registry.register('membership.subscription.sold', { handle: async () => { order.push('whatsapp'); } });
    registry.registerConsumer('membership.subscription.sold', 'member-in-app-subscription-sold-v1', {
      handle: async () => { order.push('member-inbox'); },
    });
    await registry.get('membership.subscription.sold', true)!.handle(event('membership.subscription.sold'));
    expect(order).toEqual(['whatsapp', 'member-inbox']);
    expect(registry.eventTypes()).toContain('membership.subscription.sold');
    expect(registry.eventTypes(true)).toContain('membership.subscription.sold');
    expect(registry.get('membership.subscription.sold')).not.toBeUndefined();
    expect(registry.get('membership.subscription.sold')).not.toBe(registry.get('membership.subscription.sold', true));
  });
});
