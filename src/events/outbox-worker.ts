import 'reflect-metadata';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { hostname } from 'node:os';
import { AppModule } from '../app.module';
import { OutboxDispatcher } from './outbox.dispatcher';
import { OutboxHandlerRegistry } from './outbox-handler.registry';

const logger = new Logger('OutboxWorker');

function boundedInteger(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

/**
 * Dedicated process entrypoint. It is deliberately opt-in and refuses to run
 * until at least one real handler is registered in the application module.
 * Render/process supervision owns restart policy; this loop owns polling and
 * graceful SIGTERM/SIGINT shutdown. No HTTP listener is opened.
 */
export async function runOutboxWorker(): Promise<void> {
  if (process.env.OUTBOX_WORKER_ENABLED !== 'true') {
    throw new Error('Outbox worker is disabled; set OUTBOX_WORKER_ENABLED=true only after consumer and operations review');
  }

  const pollIntervalMs = boundedInteger('OUTBOX_POLL_INTERVAL_MS', 1_000, 250, 60_000);
  const batchSize = boundedInteger('OUTBOX_BATCH_SIZE', 25, 1, 100);
  const leaseSeconds = boundedInteger('OUTBOX_LEASE_SECONDS', 60, 10, 300);

  let stopping = false;
  let wakeSleep: (() => void) | undefined;
  let app: INestApplicationContext | undefined;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    wakeSleep?.();
    logger.log(`Received ${signal}; finishing the current batch before shutdown`);
  };
  const onSigterm = () => stop('SIGTERM');
  const onSigint = () => stop('SIGINT');

  // Install handlers before Nest bootstrap so a termination signal during
  // initialization is remembered and the context is closed after bootstrap.
  process.once('SIGTERM', onSigterm);
  process.once('SIGINT', onSigint);

  try {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error', 'warn', 'log'],
    });
    if (stopping) return;

    const registry = app.get(OutboxHandlerRegistry);
    const eventTypes = registry.eventTypes();
    if (eventTypes.length === 0) {
      throw new Error('Outbox worker has no registered consumers; refusing to claim events');
    }

    const dispatcher = app.get(OutboxDispatcher);
    const workerId = `outbox-${hostname()}-${process.pid}`.replace(/[^A-Za-z0-9._:-]/g, '-').slice(0, 120);
    logger.log(`Started worker ${workerId}; consumers: ${eventTypes.join(', ')}`);

    while (!stopping) {
      try {
        const result = await dispatcher.dispatchOnce(workerId, batchSize, leaseSeconds);
        if (result.claimed > 0) {
          logger.log(`Batch complete: claimed=${result.claimed}, delivered=${result.delivered}, failed=${result.failed}, leaseLost=${result.leaseLost}`);
        }
      } catch (error) {
        logger.error('Outbox polling/dispatch cycle failed', error instanceof Error ? error.stack : String(error));
      }

      if (!stopping) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            wakeSleep = undefined;
            resolve();
          }, pollIntervalMs);
          wakeSleep = () => {
            clearTimeout(timer);
            wakeSleep = undefined;
            resolve();
          };
        });
      }
    }
  } finally {
    process.removeListener('SIGTERM', onSigterm);
    process.removeListener('SIGINT', onSigint);
    if (app) {
      await app.close();
      logger.log('Outbox worker stopped cleanly');
    }
  }
}

if (require.main === module) {
  runOutboxWorker().catch((error: unknown) => {
    logger.error('Outbox worker failed to start', error instanceof Error ? error.stack : String(error));
    process.exitCode = 1;
  });
}
