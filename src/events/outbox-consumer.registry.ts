import { Injectable } from '@nestjs/common';
import type { ClaimedOutboxEvent } from './outbox.service';

export type OutboxConsumerHandler = (event: ClaimedOutboxEvent) => Promise<void>;

export interface RegisteredOutboxConsumer {
  eventType: string;
  consumerName: string;
  handle: OutboxConsumerHandler;
}

@Injectable()
export class OutboxConsumerRegistry {
  private readonly consumers = new Map<string, RegisteredOutboxConsumer>();

  register(consumer: RegisteredOutboxConsumer): void {
    if (!/^[a-z][a-z0-9]*(\\.[a-z][a-z0-9_]*)+$/.test(consumer.eventType)) {
      throw new Error('Invalid namespaced outbox event type');
    }
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(consumer.consumerName)) {
      throw new Error('Invalid outbox consumer name');
    }
    if (typeof consumer.handle !== 'function') throw new Error('Outbox consumer handler is required');
    if (this.consumers.has(consumer.eventType)) {
      throw new Error('An outbox consumer is already registered for ' + consumer.eventType);
    }
    this.consumers.set(consumer.eventType, consumer);
  }

  getEventTypes(): string[] {
    return [...this.consumers.keys()].sort();
  }

  get(eventType: string): RegisteredOutboxConsumer | undefined {
    return this.consumers.get(eventType);
  }
}
