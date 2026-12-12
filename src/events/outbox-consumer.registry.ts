import { Inject, Injectable } from '@nestjs/common';
import type { ClaimedOutboxEvent } from './outbox.service';

export const OUTBOX_CONSUMERS = Symbol('OUTBOX_CONSUMERS');

export interface OutboxConsumer {
  /** Event types this consumer can process. Unregistered event types remain pending. */
  readonly eventTypes: readonly string[];
  /**
   * Handle one event. Implementations must use event.id as the idempotency key
   * for any external side effect; database projections must use ConsumerInbox.
   */
  handle(event: ClaimedOutboxEvent): Promise<void>;
}

@Injectable()
export class OutboxConsumerRegistry {
  private readonly byType = new Map<string, OutboxConsumer>();

  constructor(@Inject(OUTBOX_CONSUMERS) consumers: OutboxConsumer[]) {
    for (const consumer of consumers) {
      for (const eventType of consumer.eventTypes) {
        if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(eventType)) {
          throw new Error('Outbox consumer declares an invalid event type');
        }
        if (this.byType.has(eventType)) {
          throw new Error('Multiple outbox consumers registered for event type: ' + eventType);
        }
        this.byType.set(eventType, consumer);
      }
    }
  }

  eventTypes(): string[] {
    return [...this.byType.keys()];
  }

  get(eventType: string): OutboxConsumer | undefined {
    return this.byType.get(eventType);
  }
}
