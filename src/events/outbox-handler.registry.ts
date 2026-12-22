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

/** Marks a deterministic contract/recipient failure for immediate operator review. */
export class OutboxPermanentError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'OutboxPermanentError';
  }
}

@Injectable()
export class OutboxHandlerRegistry {
  private readonly handlers = new Map<string, OutboxEventHandler>();
  private readonly additionalConsumers = new Map<string, Map<string, OutboxEventHandler>>();

  register(eventType: string, handler: OutboxEventHandler): void {
    this.assertEventType(eventType);
    if (this.handlers.has(eventType)) {
      throw new Error('An Outbox handler is already registered for ' + eventType);
    }
    this.handlers.set(eventType, handler);
  }

  /** Register an independent idempotent consumer alongside the event's primary handler. */
  registerConsumer(eventType: string, consumerName: string, handler: OutboxEventHandler): void {
    this.assertEventType(eventType);
    if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(consumerName)) throw new Error('Invalid Outbox consumer name');
    const consumers = this.additionalConsumers.get(eventType) ?? new Map<string, OutboxEventHandler>();
    if (consumers.has(consumerName)) throw new Error('An Outbox consumer is already registered for ' + eventType + ': ' + consumerName);
    consumers.set(consumerName, handler);
    this.additionalConsumers.set(eventType, consumers);
  }

  get(eventType: string, includeAdditionalConsumers = false): OutboxEventHandler | undefined {
    const primary = this.handlers.get(eventType);
    const additional = includeAdditionalConsumers ? [...(this.additionalConsumers.get(eventType)?.values() ?? [])] : [];
    const all = [...(primary ? [primary] : []), ...additional];
    if (all.length === 0) return undefined;
    if (all.length === 1) return all[0];
    // Sequential execution keeps a permanent failure from racing an unfinished side effect.
    // Every consumer must be idempotent because earlier consumers may have committed before a later retry.
    return { handle: async (event) => { for (const handler of all) await handler.handle(event); } };
  }

  additionalConsumersFor(eventType: string): Array<{ consumerName: string; handler: OutboxEventHandler }> {
    return [...(this.additionalConsumers.get(eventType)?.entries() ?? [])]
      .map(([consumerName, handler]) => ({ consumerName, handler }));
  }

  additionalEventTypes(): string[] {
    return [...this.additionalConsumers.keys()].sort();
  }

  eventTypes(includeAdditionalConsumers = false): string[] {
    return includeAdditionalConsumers
      ? [...new Set([...this.handlers.keys(), ...this.additionalConsumers.keys()])].sort()
      : [...this.handlers.keys()].sort();
  }

  private assertEventType(eventType: string): void {
    if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(eventType)) {
      throw new Error('Invalid namespaced event type');
    }
  }
}
