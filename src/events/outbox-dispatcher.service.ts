import { Injectable, Logger } from '@nestjs/common';
import type { ClaimedOutboxEvent } from './outbox.service';
import { OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxService } from './outbox.service';

export interface DispatchBatchResult {
  claimed: number;
  delivered: number;
  failed: number;
  stale: number;
}

const MAX_CONCURRENCY = 16;

@Injectable()
export class OutboxDispatcherService {
  private readonly logger = new Logger(OutboxDispatcherService.name);

  constructor(
    private readonly outbox: OutboxService,
    private readonly consumers: OutboxConsumerRegistry,
  ) {}

  async runOnce(
    workerId: string,
    options: { batchSize?: number; leaseSeconds?: number; concurrency?: number } = {},
  ): Promise<DispatchBatchResult> {
    const eventTypes = this.consumers.getEventTypes();
    if (eventTypes.length === 0) return { claimed: 0, delivered: 0, failed: 0, stale: 0 };

    const requestedConcurrency = options.concurrency ?? 4;
    const concurrency = Number.isFinite(requestedConcurrency)
      ? Math.max(1, Math.min(MAX_CONCURRENCY, Math.floor(requestedConcurrency)))
      : 4;
    const events = await this.outbox.claimBatch(
      workerId,
      options.batchSize ?? 25,
      options.leaseSeconds ?? 60,
      eventTypes,
    );
    const result: DispatchBatchResult = { claimed: events.length, delivered: 0, failed: 0, stale: 0 };

    for (let offset = 0; offset < events.length; offset += concurrency) {
      const group = events.slice(offset, offset + concurrency);
      const outcomes = await Promise.all(group.map((event) => this.dispatchOne(event)));
      for (const outcome of outcomes) result[outcome] += 1;
    }
    return result;
  }

  async run(
    workerId: string,
    signal: AbortSignal,
    options: { pollIntervalMs?: number; batchSize?: number; leaseSeconds?: number; concurrency?: number } = {},
  ): Promise<void> {
    const requestedPollInterval = options.pollIntervalMs ?? 1_000;
    const pollIntervalMs = Number.isFinite(requestedPollInterval)
      ? Math.max(250, Math.min(30_000, Math.floor(requestedPollInterval)))
      : 1_000;
    if (this.consumers.getEventTypes().length === 0) {
      throw new Error('Outbox dispatcher cannot start without at least one registered consumer');
    }

    this.logger.log('Outbox dispatcher started');
    while (!signal.aborted) {
      const result = await this.runOnce(workerId, options);
      if (result.claimed > 0) {
        this.logger.log(`Outbox batch: claimed=${result.claimed} delivered=${result.delivered} failed=${result.failed} stale=${result.stale}`);
      } else {
        await this.wait(pollIntervalMs, signal);
      }
    }
    this.logger.log('Outbox dispatcher stopped');
  }

  private async dispatchOne(event: ClaimedOutboxEvent): Promise<'delivered' | 'failed' | 'stale'> {
    const consumer = this.consumers.get(event.eventType);
    if (!consumer) {
      const status = await this.outbox.markFailed(event.id, event.leaseToken, new Error('UnsupportedConsumer'));
      return status ? 'failed' : 'stale';
    }

    try {
      await consumer.handle(event);
      const acknowledged = await this.outbox.markDelivered(event.id, event.leaseToken);
      if (!acknowledged) {
        this.logger.warn(`Delivery acknowledgement fenced by lease for event ${event.id}`);
        return 'stale';
      }
      return 'delivered';
    } catch (error) {
      const status = await this.outbox.markFailed(event.id, event.leaseToken, error);
      if (!status) {
        this.logger.warn(`Failure acknowledgement fenced by lease for event ${event.id}`);
        return 'stale';
      }
      this.logger.error(`Consumer ${consumer.consumerName} failed for event ${event.id}; state=${status}`);
      return 'failed';
    }
  }

  private wait(milliseconds: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) return resolve();
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, milliseconds);
      signal.addEventListener('abort', finish, { once: true });
    });
  }
}
