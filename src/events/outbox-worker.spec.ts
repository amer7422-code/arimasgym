import { NestFactory } from '@nestjs/core';
import { OutboxDispatcher } from './outbox.dispatcher';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import { WorkerHeartbeatService } from './worker-heartbeat.service';
import { calculatePollDelay, runOutboxWorker } from './outbox-worker';

jest.mock('@nestjs/core', () => ({
  NestFactory: { createApplicationContext: jest.fn() },
}));
jest.mock('../app.module', () => ({ AppModule: class AppModule {} }));

const createApp = (registry: OutboxHandlerRegistry, dispatcher: OutboxDispatcher) => {
  const heartbeat = {
    start: jest.fn().mockResolvedValue(undefined),
    pollStarted: jest.fn().mockResolvedValue(undefined),
    pollSucceeded: jest.fn().mockResolvedValue(undefined),
    pollFailed: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
  };
  return {
  heartbeat,
  get: jest.fn((token: unknown) => {
    if (token === OutboxHandlerRegistry) return registry;
    if (token === OutboxDispatcher) return dispatcher;
    if (token === WorkerHeartbeatService) return heartbeat;
    throw new Error('Unexpected provider lookup');
  }),
  close: jest.fn().mockResolvedValue(undefined),
  };
};

describe('Outbox worker process lifecycle', () => {
  const originalEnv = {
    enabled: process.env.OUTBOX_WORKER_ENABLED,
    poll: process.env.OUTBOX_POLL_INTERVAL_MS,
    batch: process.env.OUTBOX_BATCH_SIZE,
    concurrency: process.env.OUTBOX_CONCURRENCY,
    lease: process.env.OUTBOX_LEASE_SECONDS,
    maxBackoff: process.env.OUTBOX_MAX_BACKOFF_MS,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OUTBOX_WORKER_ENABLED = 'true';
    delete process.env.OUTBOX_POLL_INTERVAL_MS;
    delete process.env.OUTBOX_BATCH_SIZE;
    delete process.env.OUTBOX_CONCURRENCY;
    delete process.env.OUTBOX_LEASE_SECONDS;
    delete process.env.OUTBOX_MAX_BACKOFF_MS;
  });

  afterAll(() => {
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore('OUTBOX_WORKER_ENABLED', originalEnv.enabled);
    restore('OUTBOX_POLL_INTERVAL_MS', originalEnv.poll);
    restore('OUTBOX_BATCH_SIZE', originalEnv.batch);
    restore('OUTBOX_CONCURRENCY', originalEnv.concurrency);
    restore('OUTBOX_LEASE_SECONDS', originalEnv.lease);
    restore('OUTBOX_MAX_BACKOFF_MS', originalEnv.maxBackoff);
  });

  it('calculates bounded exponential delays with jitter', () => {
    expect(calculatePollDelay(1_000, 0, 10_000, () => 0.5)).toBe(1_000);
    expect(calculatePollDelay(1_000, 1, 10_000, () => 0.5)).toBe(1_000);
    expect(calculatePollDelay(1_000, 2, 10_000, () => 0.5)).toBe(2_000);
    expect(calculatePollDelay(1_000, 3, 10_000, () => 0.5)).toBe(4_000);
    expect(calculatePollDelay(1_000, 20, 5_000, () => 1)).toBe(5_000);
    expect(calculatePollDelay(1_000, 2, 10_000, () => 0)).toBe(1_600);
  });

  it('refuses to start unless explicitly enabled', async () => {
    process.env.OUTBOX_WORKER_ENABLED = 'false';

    await expect(runOutboxWorker()).rejects.toThrow('Outbox worker is disabled');
    expect(NestFactory.createApplicationContext).not.toHaveBeenCalled();
  });

  it('rejects an invalid bounded setting before creating the application context', async () => {
    process.env.OUTBOX_BATCH_SIZE = '0';

    await expect(runOutboxWorker()).rejects.toThrow('OUTBOX_BATCH_SIZE must be an integer');
    expect(NestFactory.createApplicationContext).not.toHaveBeenCalled();
  });

  it('rejects invalid dispatch concurrency before creating the application context', async () => {
    process.env.OUTBOX_CONCURRENCY = '26';

    await expect(runOutboxWorker()).rejects.toThrow('OUTBOX_CONCURRENCY must be an integer between 1 and 25');
    expect(NestFactory.createApplicationContext).not.toHaveBeenCalled();
  });

  it('rejects a max backoff below the polling interval', async () => {
    process.env.OUTBOX_POLL_INTERVAL_MS = '2000';
    process.env.OUTBOX_MAX_BACKOFF_MS = '1_000';

    await expect(runOutboxWorker()).rejects.toThrow('OUTBOX_MAX_BACKOFF_MS must be an integer between 2000 and 300000');
    expect(NestFactory.createApplicationContext).not.toHaveBeenCalled();
  });

  it('closes the application context and refuses to run without consumers', async () => {
    const registry = new OutboxHandlerRegistry();
    const dispatcher = {} as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).rejects.toThrow('no registered consumers');
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('does not start when only primary handlers are registered', async () => {
    const registry = new OutboxHandlerRegistry();
    registry.register('membership.subscription.sold', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = { dispatchAdditionalConsumersOnce: jest.fn() } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).rejects.toThrow('no registered consumers');
    expect(dispatcher.dispatchAdditionalConsumersOnce).not.toHaveBeenCalled();
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('captures SIGTERM during Nest bootstrap and closes without starting a poll', async () => {
    const registry = new OutboxHandlerRegistry();
    registry.registerConsumer('member.created', 'worker-test-consumer-v1', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = { dispatchAdditionalConsumersOnce: jest.fn() } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockImplementation(async () => {
      process.emit('SIGTERM');
      return app as never;
    });

    await expect(runOutboxWorker()).resolves.toBeUndefined();
    expect(dispatcher.dispatchAdditionalConsumersOnce).not.toHaveBeenCalled();
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('continues polling after a transient database/dispatch failure', async () => {
    process.env.OUTBOX_POLL_INTERVAL_MS = '250';
    process.env.OUTBOX_CONCURRENCY = '3';
    const registry = new OutboxHandlerRegistry();
    registry.registerConsumer('member.created', 'worker-test-consumer-v1', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = {
      dispatchAdditionalConsumersOnce: jest.fn()
        .mockRejectedValueOnce(new Error('database unavailable'))
        .mockImplementationOnce(async () => {
          process.emit('SIGTERM');
          return { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
        }),
    } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).resolves.toBeUndefined();
    expect(dispatcher.dispatchAdditionalConsumersOnce).toHaveBeenCalledTimes(2);
    expect(dispatcher.dispatchAdditionalConsumersOnce).toHaveBeenNthCalledWith(1, expect.any(String), 25, 60, 3);
    expect(dispatcher.dispatchAdditionalConsumersOnce).toHaveBeenNthCalledWith(2, expect.any(String), 25, 60, 3);
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('finishes the active dispatch and closes cleanly after SIGTERM without another poll', async () => {
    const registry = new OutboxHandlerRegistry();
    registry.registerConsumer('member.created', 'worker-test-consumer-v1', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = {
      dispatchAdditionalConsumersOnce: jest.fn().mockImplementation(async () => {
        process.emit('SIGTERM');
        return { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
      }),
    } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).resolves.toBeUndefined();
    expect(dispatcher.dispatchAdditionalConsumersOnce).toHaveBeenCalledTimes(1);
    expect(app.close).toHaveBeenCalledTimes(1);
  });
});
