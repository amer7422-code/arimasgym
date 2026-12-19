import 'reflect-metadata';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../app.module';
import { OutboxDispatcher } from './outbox.dispatcher';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import { WorkerHeartbeatService } from './worker-heartbeat.service';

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

/** Bounded exponential backoff with jitter for consecutive poll-cycle failures. */
export function calculatePollDelay(
  pollIntervalMs: number,
  consecutiveFailures: number,
  maxBackoffMs: number,
  random: () => number = Math.random,
): number {
  if (consecutiveFailures <= 0) return pollIntervalMs;
  const exponent = Math.min(consecutiveFailures - 1, 20);
  const ceiling = Math.min(maxBackoffMs, pollIntervalMs * 2 ** exponent);
  const jitter = 0.8 + Math.max(0, Math.min(1, random())) * 0.4;
  return Math.min(maxBackoffMs, Math.max(pollIntervalMs, Math.round(ceiling * jitter)));
}

/**
 * Dedicated process entrypoint. It is deliberately opt-in and refuses to run
 * until at least one real handler is registered in the application module.
 * Render/process supervision owns restart policy; this loop owns polling,
 * bounded database/dispatch-failure backoff, and graceful signal shutdown.
 * No HTTP listener is opened.
 */
export async function runOutboxWorker(): Promise<void> {
  if (process.env.OUTBOX_WORKER_ENABLED !== 'true') {
    throw new Error('Outbox worker is disabled; set OUTBOX_WORKER_ENABLED=true only after consumer and operations review');
  }

  const pollIntervalMs = boundedInteger('OUTBOX_POLL_INTERVAL_MS', 1_000, 250, 60_000);
  const batchSize = boundedInteger('OUTBOX_BATCH_SIZE', 25, 1, 100);
  const concurrency = boundedInteger('OUTBOX_CONCURRENCY', 5, 1, 25);
  const leaseSeconds = boundedInteger('OUTBOX_LEASE_SECONDS', 60, 10, 300);
  const maxBackoffMs = boundedInteger('OUTBOX_MAX_BACKOFF_MS', Math.max(30_000, pollIntervalMs), pollIntervalMs, 300_000);

  let stopping = false;
  let wakeSleep: (() => void) | undefined;
  let app: INestApplicationContext | undefined;
  let heartbeat: WorkerHeartbeatService | undefined;
  let workerId: string | undefined;
  let consecutiveFailures = 0;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    wakeSleep?.();
    logger.log(`Received ${signal}; finishing the current batch before shutdown`);
  };
  const onSigterm = () => stop('SIGTERM');
  const onSigint = () => stop('SIGINT');

  process.once('SIGTERM', onSigterm);
  process.once('SIGINT', onSigint);

  try {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error', 'warn', 'log'],
    });
    if (stopping) return;

    const registry = app.get(OutboxHandlerRegistry);
    const eventTypes = registry.additionalEventTypes();
    if (eventTypes.length === 0) {
      throw new Error('Outbox worker has no registered consumers; refusing to claim events');
    }

    const dispatcher = app.get(OutboxDispatcher);
    const heartbeatService = app.get(WorkerHeartbeatService);
    heartbeat = heartbeatService;
    const activeWorkerId = `outbox-${hostname()}-${process.pid}-${randomUUID()}`.replace(/[^A-Za-z0-9._:-]/g, '-').slice(0, 120);
    workerId = activeWorkerId;
    await heartbeatService.start(activeWorkerId, hostname().slice(0, 255), process.pid);
    logger.log(`Started worker ${activeWorkerId}; consumers: ${eventTypes.join(', ')}`);

    while (!stopping) {
      let delayMs = pollIntervalMs;
      try {
        await heartbeatService.pollStarted(activeWorkerId);
        const result = await dispatcher.dispatchAdditionalConsumersOnce(activeWorkerId, batchSize, leaseSeconds, concurrency);
        await heartbeatService.pollSucceeded(activeWorkerId, result);
        consecutiveFailures = 0;
        if (result.claimed > 0) {
          logger.log(`Batch complete: claimed=${result.claimed}, delivered=${result.delivered}, failed=${result.failed}, leaseLost=${result.leaseLost}`);
        }
      } catch (error) {
        consecutiveFailures += 1;
        try {
          await heartbeatService.pollFailed(activeWorkerId);
        } catch (heartbeatError) {
          logger.error('Unable to persist worker failure heartbeat', heartbeatError instanceof Error ? heartbeatError.stack : String(heartbeatError));
        }
        delayMs = calculatePollDelay(pollIntervalMs, consecutiveFailures, maxBackoffMs);
        logger.error(
          `Outbox polling/dispatch cycle failed; consecutiveFailures=${consecutiveFailures}, retryInMs=${delayMs}`,
          error instanceof Error ? error.stack : String(error),
        );
      }

      if (!stopping) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            wakeSleep = undefined;
            resolve();
          }, delayMs);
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
      if (workerId && heartbeat) {
        try {
          await heartbeat.stop(workerId);
        } catch (heartbeatError) {
          logger.error('Unable to persist worker shutdown heartbeat', heartbeatError instanceof Error ? heartbeatError.stack : String(heartbeatError));
        }
      }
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
