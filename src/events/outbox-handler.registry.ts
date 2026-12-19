import { Injectable } from '@nestjs/common';
import type { ClaimedOutboxEvent } from './outbox.service';

/**
 * External handlers must use event.id as their provider idempotency key.
 * A handler may be invoked more than once when a provider accepts a request
 * but the worker loses the acknowledgement or its lease expires.
 */
export interface OutboxEventHandler {
  handle(event: ClaimedOutboxEvent): Promise<void>;
}

@Injectable()
export class OutboxHandlerRegistry {
  private readonly handlers = new Map<string, OutboxEventHandler>();

  register(eventType: string, handler: OutboxEventHandler): void {
    if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(eventType)) {
      throw new Error('Invalid namespaced event type');
    }
    if (this.handlers.has(eventType)) {
      throw new Error('An Outbox handler is already registered for ' + eventType);
    }
    this.handlers.set(eventType, handler);
  }

  get(eventType: string): OutboxEventHandler | undefined {
    return this.handlers.get(eventType);
  }

  eventTypes(): string[] {
    return [...this.handlers.keys()].sort();
  }
}


/** Marks a deterministic contract/recipient failure for immediate operator review. */
export class OutboxPermanentError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'OutboxPermanentError';
  }
}
