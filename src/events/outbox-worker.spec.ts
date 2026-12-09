import { NestFactory } from '@nestjs/core';
import { OutboxDispatcher } from './outbox.dispatcher';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import { runOutboxWorker } from './outbox-worker';

jest.mock('@nestjs/core', () => ({
  NestFactory: { createApplicationContext: jest.fn() },
}));
jest.mock('../app.module', () => ({ AppModule: class AppModule {} }));

const createApp = (registry: OutboxHandlerRegistry, dispatcher: OutboxDispatcher) => ({
  get: jest.fn((token: unknown) => {
    if (token === OutboxHandlerRegistry) return registry;
    if (token === OutboxDispatcher) return dispatcher;
    throw new Error('Unexpected provider lookup');
  }),
  close: jest.fn().mockResolvedValue(undefined),
});

describe('Outbox worker process lifecycle', () => {
  const originalEnv = {
    enabled: process.env.OUTBOX_WORKER_ENABLED,
    poll: process.env.OUTBOX_POLL_INTERVAL_MS,
    batch: process.env.OUTBOX_BATCH_SIZE,
    lease: process.env.OUTBOX_LEASE_SECONDS,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OUTBOX_WORKER_ENABLED = 'true';
    delete process.env.OUTBOX_POLL_INTERVAL_MS;
    delete process.env.OUTBOX_BATCH_SIZE;
    delete process.env.OUTBOX_LEASE_SECONDS;
  });

  afterAll(() => {
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore('OUTBOX_WORKER_ENABLED', originalEnv.enabled);
    restore('OUTBOX_POLL_INTERVAL_MS', originalEnv.poll);
    restore('OUTBOX_BATCH_SIZE', originalEnv.batch);
    restore('OUTBOX_LEASE_SECONDS', originalEnv.lease);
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

  it('closes the application context and refuses to run without consumers', async () => {
    const registry = new OutboxHandlerRegistry();
    const dispatcher = {} as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).rejects.toThrow('no registered consumers');
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('captures SIGTERM during Nest bootstrap and closes without starting a poll', async () => {
    const registry = new OutboxHandlerRegistry();
    registry.register('member.created', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = { dispatchOnce: jest.fn() } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockImplementation(async () => {
      process.emit('SIGTERM');
      return app as never;
    });

    await expect(runOutboxWorker()).resolves.toBeUndefined();
    expect(dispatcher.dispatchOnce).not.toHaveBeenCalled();
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('continues polling after a transient database/dispatch failure', async () => {
    process.env.OUTBOX_POLL_INTERVAL_MS = '250';
    const registry = new OutboxHandlerRegistry();
    registry.register('member.created', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = {
      dispatchOnce: jest.fn()
        .mockRejectedValueOnce(new Error('database unavailable'))
        .mockImplementationOnce(async () => {
          process.emit('SIGTERM');
          return { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
        }),
    } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).resolves.toBeUndefined();
    expect(dispatcher.dispatchOnce).toHaveBeenCalledTimes(2);
    expect(app.close).toHaveBeenCalledTimes(1);
  });

  it('finishes the active dispatch and closes cleanly after SIGTERM without another poll', async () => {
    const registry = new OutboxHandlerRegistry();
    registry.register('member.created', { handle: jest.fn().mockResolvedValue(undefined) });
    const dispatcher = {
      dispatchOnce: jest.fn().mockImplementation(async () => {
        process.emit('SIGTERM');
        return { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
      }),
    } as unknown as OutboxDispatcher;
    const app = createApp(registry, dispatcher);
    jest.mocked(NestFactory.createApplicationContext).mockResolvedValue(app as never);

    await expect(runOutboxWorker()).resolves.toBeUndefined();
    expect(dispatcher.dispatchOnce).toHaveBeenCalledTimes(1);
    expect(app.close).toHaveBeenCalledTimes(1);
  });
});
