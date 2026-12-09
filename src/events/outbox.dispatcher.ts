import { Injectable } from '@nestjs/common';
import { OutboxService } from './outbox.service';
import { OutboxHandlerRegistry } from './outbox-handler.registry';

export interface OutboxDispatchResult {
  claimed: number;
  delivered: number;
  failed: number;
  leaseLost: number;
  unsupported: number;
}

@Injectable()
export class OutboxDispatcher {
  constructor(
    private readonly outbox: OutboxService,
    private readonly handlers: OutboxHandlerRegistry,
  ) {}

  async dispatchOnce(workerId: string, batchSize = 25, leaseSeconds = 60): Promise<OutboxDispatchResult> {
    const eventTypes = this.handlers.eventTypes();
    // An empty registry is a safe idle state: do not claim events that cannot
    // be handled, and never acknowledge an event without a real consumer.
    if (eventTypes.length === 0) {
      return { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
    }

    const events = await this.outbox.claimBatch(workerId, batchSize, leaseSeconds, eventTypes);
    const result: OutboxDispatchResult = {
      claimed: events.length, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0,
    };

    const outcomes = await Promise.allSettled(events.map(async (event) => {
      const handler = this.handlers.get(event.eventType);
      if (!handler) {
        // Defensive only: claimBatch is filtered to the registry snapshot.
        // Never mark an event delivered when no handler exists.
        result.unsupported += 1;
        const failed = await this.outbox.markFailed(event.id, event.leaseToken, new Error('HandlerUnavailable'));
        if (failed) result.failed += 1;
        else result.leaseLost += 1;
        return;
      }
      try {
        if (event.schemaVersion !== 1) {
          result.unsupported += 1;
          const deadLettered = await this.outbox.markDeadLetter(event.id, event.leaseToken, 'UNSUPPORTED_SCHEMA_VERSION');
          if (deadLettered) result.failed += 1;
          else result.leaseLost += 1;
          return;
        }
        await handler.handle(event);
        const acknowledged = await this.outbox.markDelivered(event.id, event.leaseToken);
        if (acknowledged) result.delivered += 1;
        else result.leaseLost += 1;
      } catch (error) {
        const failed = await this.outbox.markFailed(event.id, event.leaseToken, error);
        if (failed) result.failed += 1;
        else result.leaseLost += 1;
      }
    }));

    // Wait for every event in the claimed batch before surfacing an
    // infrastructure failure. The worker must never start another poll
    // while handlers from this batch are still running.
    const failedOutcome = outcomes.find((outcome) => outcome.status === 'rejected');
    if (failedOutcome?.status === 'rejected') throw failedOutcome.reason;

    return result;
  }
}
