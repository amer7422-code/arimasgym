import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxDispatcherService } from './outbox-dispatcher.service';
import { parseEnv } from '../config/env';

function readBoundedInteger(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(name + ' must be an integer between ' + min + ' and ' + max);
  }
  return value;
}

async function bootstrapWorker(): Promise<void> {
  const logger = new Logger('OutboxWorker');
  if (process.env.OUTBOX_WORKER_ENABLED !== 'true') {
    logger.log('Worker disabled; set OUTBOX_WORKER_ENABLED=true only after registering reviewed consumers');
    return;
  }

  const parsed = parseEnv(process.env);
  if (!parsed.ok || !parsed.env.databaseConfigured) {
    throw new Error('Outbox worker requires a valid application environment and DATABASE_URL');
  }

  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  const registry = app.get(OutboxConsumerRegistry);
  if (registry.getEventTypes().length === 0) {
    await app.close();
    throw new Error('Outbox worker is enabled but no reviewed consumer adapters are registered; refusing to claim events');
  }

  const dispatcher = app.get(OutboxDispatcherService);
  const workerId = process.env.OUTBOX_WORKER_ID ?? `arimas-worker:${process.pid}`;
  const abort = new AbortController();
  const stop = () => abort.abort();
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  try {
    await dispatcher.run(workerId, abort.signal, {
      batchSize: readBoundedInteger('OUTBOX_BATCH_SIZE', 25, 1, 100),
      leaseSeconds: readBoundedInteger('OUTBOX_LEASE_SECONDS', 60, 10, 300),
      concurrency: readBoundedInteger('OUTBOX_CONCURRENCY', 4, 1, 16),
      pollIntervalMs: readBoundedInteger('OUTBOX_POLL_INTERVAL_MS', 1_000, 250, 30_000),
    });
  } finally {
    process.removeListener('SIGTERM', stop);
    process.removeListener('SIGINT', stop);
    await app.close();
  }
}

void bootstrapWorker().catch((error: unknown) => {
  const logger = new Logger('OutboxWorker');
  logger.error(error instanceof Error ? error.message : 'Outbox worker failed');
  process.exitCode = 1;
});
