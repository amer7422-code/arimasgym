import { Injectable } from '@nestjs/common';
import { OutboxService } from './outbox.service';
import { OutboxHandlerRegistry, OutboxPermanentError } from './outbox-handler.registry';

export interface OutboxDispatchResult {
  claimed: number;
  delivered: number;
  failed: number;
  leaseLost: number;
  unsupported: number;
}

const MAX_DISPATCH_CONCURRENCY = 25;

@Injectable()
export class OutboxDispatcher {
  constructor(
    private readonly outbox: OutboxService,
    private readonly handlers: OutboxHandlerRegistry,
  ) {}

  /**
   * Dispatches only additional consumers using their own delivery rows and leases.
   * It never invokes primary handlers and never changes OutboxEvent.status.
   */
  async dispatchAdditionalConsumersOnce(
    workerId: string,
    batchSize = 25,
    leaseSeconds = 60,
    concurrency = 5,
  ): Promise<OutboxDispatchResult> {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_DISPATCH_CONCURRENCY) {
      throw new Error(`concurrency must be an integer between 1 and ${MAX_DISPATCH_CONCURRENCY}`);
    }
    const result: OutboxDispatchResult = { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
    for (const eventType of this.handlers.additionalEventTypes()) {
      for (const consumer of this.handlers.additionalConsumersFor(eventType)) {
        const events = await this.outbox.claimConsumerBatch(
          workerId, consumer.consumerName, [eventType], Math.min(batchSize, concurrency), leaseSeconds,
        );
        result.claimed += events.length;
        const processEvent = async (event: (typeof events)[number]): Promise<void> => {
          try {
            if (event.schemaVersion !== 1) {
              result.unsupported += 1;
              const done = await this.outbox.markConsumerDeadLetter(
                consumer.consumerName, event.id, event.consumerLeaseToken, 'UnsupportedSchemaVersion',
              );
              if (done) result.failed += 1;
              else result.leaseLost += 1;
              return;
            }
            await consumer.handler.handle(event);
            const done = await this.outbox.markConsumerDelivered(
              consumer.consumerName, event.id, event.consumerLeaseToken,
            );
            if (done) result.delivered += 1;
            else result.leaseLost += 1;
          } catch (error) {
            if (error instanceof OutboxPermanentError) {
              result.unsupported += 1;
              const done = await this.outbox.markConsumerDeadLetter(
                consumer.consumerName, event.id, event.consumerLeaseToken, error.code,
              );
              if (done) result.failed += 1;
              else result.leaseLost += 1;
            } else {
              const done = await this.outbox.markConsumerFailed(
                consumer.consumerName, event.id, event.consumerLeaseToken, error,
              );
              if (done) result.failed += 1;
              else result.leaseLost += 1;
            }
          }
        };
        let nextIndex = 0;
        let hasInfrastructureError = false;
        let infrastructureError: unknown;
        await Promise.all(Array.from({ length: Math.min(concurrency, events.length) }, async () => {
          while (true) {
            const index = nextIndex++;
            if (index >= events.length) return;
            try {
              await processEvent(events[index]);
            } catch (error) {
              if (!hasInfrastructureError) {
                hasInfrastructureError = true;
                infrastructureError = error;
              }
            }
          }
        }));
        if (hasInfrastructureError) throw infrastructureError;
      }
    }
    return result;
  }

  async dispatchOnce(
    workerId: string,
    batchSize = 25,
    leaseSeconds = 60,
    concurrency = 5,
    // Narrows the claim to these registered types; types without a handler are ignored.
    onlyEventTypes?: readonly string[],
    includeAdditionalConsumers = false,
  ): Promise<OutboxDispatchResult> {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_DISPATCH_CONCURRENCY) {
      throw new Error(`concurrency must be an integer between 1 and ${MAX_DISPATCH_CONCURRENCY}`);
    }

    const registered = this.handlers.eventTypes(includeAdditionalConsumers);
    const eventTypes = onlyEventTypes ? registered.filter((type) => onlyEventTypes.includes(type)) : registered;
    // An empty registry is a safe idle state: do not claim events that cannot
    // be handled, and never acknowledge an event without a real consumer.
    if (eventTypes.length === 0) {
      return { claimed: 0, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0 };
    }

    // Do not lease more events than can start immediately: otherwise queued events
    // may expire while waiting behind the in-process concurrency limit.
    const claimLimit = Math.min(batchSize, concurrency);
    const events = await this.outbox.claimBatch(workerId, claimLimit, leaseSeconds, eventTypes);
    const result: OutboxDispatchResult = {
      claimed: events.length, delivered: 0, failed: 0, leaseLost: 0, unsupported: 0,
    };

    const processEvent = async (event: (typeof events)[number]): Promise<void> => {
      const handler = this.handlers.get(event.eventType, includeAdditionalConsumers);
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
          const deadLettered = await this.outbox.markDeadLetter(event.id, event.leaseToken);
          if (deadLettered) result.failed += 1;
          else result.leaseLost += 1;
          return;
        }
        await handler.handle(event);
        const acknowledged = await this.outbox.markDelivered(event.id, event.leaseToken);
        if (acknowledged) result.delivered += 1;
        else result.leaseLost += 1;
      } catch (error) {
        if (error instanceof OutboxPermanentError) {
          result.unsupported += 1;
          const deadLettered = await this.outbox.markDeadLetter(event.id, event.leaseToken, error.code);
          if (deadLettered) result.failed += 1;
          else result.leaseLost += 1;
          return;
        }
        const failed = await this.outbox.markFailed(event.id, event.leaseToken, error);
        if (failed) result.failed += 1;
        else result.leaseLost += 1;
      }
    };

    // Bound simultaneous provider work independently from the claim batch size.
    // Continue through the whole claimed batch even if a state write fails, then
    // surface the first infrastructure error so the worker backs off before polling.
    let nextIndex = 0;
    let hasInfrastructureError = false;
    let infrastructureError: unknown;
    const workerCount = Math.min(concurrency, events.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= events.length) return;
        try {
          await processEvent(events[index]);
        } catch (error) {
          if (!hasInfrastructureError) {
            hasInfrastructureError = true;
            infrastructureError = error;
          }
        }
      }
    }));

    if (hasInfrastructureError) throw infrastructureError;
    return result;
  }
}
