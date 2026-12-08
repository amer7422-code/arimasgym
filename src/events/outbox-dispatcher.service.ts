import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OutboxConsumerRegistry } from './outbox-consumer.registry';
import { OutboxService, type ClaimedOutboxEvent } from './outbox.service';

const POLL_INTERVAL_MS = 1_000;
const ERROR_BACKOFF_MS = 5_000;
const BATCH_SIZE = 25;
const LEASE_SECONDS = 60;

@Injectable()
export class OutboxDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private readonly workerId = 'outbox:' + randomUUID();
  private stopped = true;
  private loopPromise: Promise<void> | null = null;

  constructor(
    private readonly outbox: OutboxService,
    private readonly consumers: OutboxConsumerRegistry,
  ) {}

  onModuleInit(): void {
    const eventTypes = this.consumers.eventTypes();
    if (eventTypes.length === 0) {
      this.logger.warn('No outbox consumers registered; dispatcher will remain idle and will not claim events');
      return;
    }
    this.stopped = false;
    this.logger.log('Starting dispatcher with ' + eventTypes.length + ' registered event type(s)');
    this.loopPromise = this.runLoop();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.loopPromise) await this.loopPromise;
    this.logger.log('Dispatcher stopped');
  }

  /** One bounded polling cycle, exposed for deterministic tests and controlled operations. */
  async runOnce(): Promise<number> {
    const eventTypes = this.consumers.eventTypes();
    if (eventTypes.length === 0) return 0;

    const events = await this.outbox.claimBatch(this.workerId, BATCH_SIZE, LEASE_SECONDS, eventTypes);
    for (const event of events) await this.deliver(event);
    return events.length;
  }

  private async deliver(event: ClaimedOutboxEvent): Promise<void> {
    const consumer = this.consumers.get(event.eventType);
    // The SQL claim is filtered by the registry. This guard protects against a registry
    // change or malformed test double without acknowledging an event we cannot handle.
    if (!consumer) {
      this.logger.error('Claimed event has no registered consumer; eventId=' + event.id);
      await this.outbox.markFailed(event.id, event.leaseToken, new Error('ConsumerUnavailable'));
      return;
    }

    try {
      await consumer.handle(event);
      const acknowledged = await this.outbox.markDelivered(event.id, event.leaseToken);
      if (!acknowledged) this.logger.warn('Delivery completed after lease fencing; eventId=' + event.id);
    } catch (error) {
      const status = await this.outbox.markFailed(event.id, event.leaseToken, error);
      this.logger.warn('Consumer failed; eventId=' + event.id + '; state=' + (status ?? 'LEASE_LOST'));
    }
  }

  private async runLoop(): Promise<void> {
    while (!this.stopped) {
      try {
        const processed = await this.runOnce();
        if (processed === 0) await this.sleep(POLL_INTERVAL_MS);
      } catch (error) {
        const name = error instanceof Error ? error.name : 'UnknownError';
        this.logger.error('Polling cycle failed; error=' + name);
        await this.sleep(ERROR_BACKOFF_MS);
      }
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
