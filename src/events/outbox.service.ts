import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, type OutboxStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { actorRolesOf } from '../auth/staff-scope';
import { currentStore } from '../common/request-context';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient;
export interface DomainEventInput {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  branchId?: string | null;
  currency?: string | null;
  causationId?: string | null;
  payload: Prisma.InputJsonObject;
}
export interface ClaimedOutboxEvent {
  id: string; eventType: string; schemaVersion: number; occurredAt: Date;
  aggregateType: string; aggregateId: string; aggregateVersion: number;
  branchId: string | null; currency: string | null; payload: Prisma.JsonValue; attempts: number; leaseToken: string; leaseExpiresAt: Date;
}
const MAX_ATTEMPTS = 8;
const MAX_BATCH_SIZE = 100;
const MAX_LEASE_SECONDS = 300;
const SENSITIVE_KEY = /(password|passphrase|otp|access.?token|refresh.?token|token.?hash|authorization|secret|credential|phone|full.?name|birth.?date|emergency.?contact|email)/i;

function assertSafePayload(value: unknown, path = 'payload'): void {
  if (Array.isArray(value)) { value.forEach((item, index) => assertSafePayload(item, path + '[' + index + ']')); return; }
  if (!value || typeof value !== 'object' || value instanceof Date) return;
  for (const [key, nested] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(key)) throw new Error('Sensitive event field is prohibited: ' + path + '.' + key);
    assertSafePayload(nested, path + '.' + key);
  }
}
function retryDelayMs(attempt: number): number {
  const base = Math.min(60_000 * 2 ** Math.max(0, attempt - 1), 60 * 60_000);
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // Call only with the transaction that owns the source mutation and its audit row.
  async append(tx: Db, input: DomainEventInput): Promise<{ eventId: string; aggregateVersion: number }> {
    if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(input.eventType)) throw new Error('Invalid namespaced event type');
    if (!/^[a-z][a-z0-9_]*$/.test(input.aggregateType)) throw new Error('Invalid aggregate type');
    if (!input.aggregateId) throw new Error('aggregateId is required');
    if (input.currency && !/^[A-Z]{3}$/.test(input.currency)) throw new Error('currency must be an ISO 4217 code');
    assertSafePayload(input.payload);
    await tx.$queryRawUnsafe<{ locked: boolean }[]>('WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended($1, 0))) SELECT TRUE AS locked FROM lock', input.aggregateType + ':' + input.aggregateId);
    const latest = await tx.outboxEvent.findFirst({
      where: { aggregateType: input.aggregateType, aggregateId: input.aggregateId },
      orderBy: { aggregateVersion: 'desc' }, select: { aggregateVersion: true },
    });
    const aggregateVersion = (latest?.aggregateVersion ?? 0) + 1;
    const store = currentStore();
    const eventId = randomUUID();
    await tx.outboxEvent.create({ data: {
      id: eventId, eventType: input.eventType, schemaVersion: 1, occurredAt: new Date(),
      aggregateType: input.aggregateType, aggregateId: input.aggregateId, aggregateVersion,
      branchId: input.branchId ?? null, actorUserId: store?.staff?.userId ?? null,
      actorRoles: (store?.staff ? actorRolesOf(store.staff) : null) ?? (store?.memberId ? ['MEMBER'] : []),
      correlationId: store?.requestId ?? null, causationId: input.causationId ?? null,
      currency: input.currency ?? null, payload: input.payload,
    } });
    return { eventId, aggregateVersion };
  }

  // SKIP LOCKED allows multiple workers without duplicate concurrent claims.
  async claimBatch(workerId: string, requestedLimit = 25, leaseSeconds = 60, eventTypes?: string[]): Promise<ClaimedOutboxEvent[]> {
    if (eventTypes !== undefined && eventTypes.some((type) => !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(type))) throw new Error('Invalid event type filter');
    if (eventTypes !== undefined && eventTypes.length === 0) return [];
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(workerId)) throw new Error('Invalid workerId');
    const limit = Math.max(1, Math.min(MAX_BATCH_SIZE, Math.floor(requestedLimit)));
    const lease = Math.max(10, Math.min(MAX_LEASE_SECONDS, Math.floor(leaseSeconds)));
    const leaseToken = workerId.slice(0, 80) + ':' + randomUUID();
    return this.prisma.$transaction(async (tx) => {
      await tx.outboxEvent.updateMany({
        where: { status: 'PROCESSING', attempts: { gte: MAX_ATTEMPTS }, leaseExpiresAt: { lt: new Date() }, ...(eventTypes ? { eventType: { in: eventTypes } } : {}) },
        data: { status: 'DEAD_LETTER', lockedAt: null, leaseExpiresAt: null, lockedBy: null, lastError: 'Worker lease expired after maximum attempts' },
      });
      return tx.$queryRawUnsafe<ClaimedOutboxEvent[]>(
      `WITH candidates AS (
        SELECT event.id FROM outbox_events AS event
        WHERE (
          (event.status = 'PENDING' AND event.available_at <= NOW())
          OR (event.status = 'PROCESSING' AND event.attempts < 8 AND event.lease_expires_at <= NOW())
        )
        -- Strict per-aggregate ordering: any earlier non-delivered event blocks this one.
        -- A DEAD_LETTER therefore pauses later events for the same aggregate until replay/operator action.
        AND ($4::text[] IS NULL OR event.event_type = ANY($4::text[]))
        AND NOT EXISTS (
          SELECT 1 FROM outbox_events AS prior
          WHERE prior.aggregate_type = event.aggregate_type
            AND prior.aggregate_id = event.aggregate_id
            AND prior.aggregate_version < event.aggregate_version
            AND prior.status <> 'DELIVERED'
        )
        ORDER BY event.available_at ASC, event.created_at ASC
        LIMIT $3 FOR UPDATE OF event SKIP LOCKED
      )
      UPDATE outbox_events AS event
      SET status = 'PROCESSING', locked_at = NOW(), lease_expires_at = NOW() + ($2 * INTERVAL '1 second'), locked_by = $1, attempts = event.attempts + 1
      FROM candidates WHERE event.id = candidates.id
      RETURNING event.id, event.locked_by AS "leaseToken", event.event_type AS "eventType", event.schema_version AS "schemaVersion",
        event.occurred_at AS "occurredAt", event.aggregate_type AS "aggregateType",
        event.aggregate_id AS "aggregateId", event.aggregate_version AS "aggregateVersion",
        event.branch_id AS "branchId", event.currency, event.payload, event.attempts, event.lease_expires_at AS "leaseExpiresAt"`,
      leaseToken, lease, limit, eventTypes ?? null,
      );
    });
  }

  async markDelivered(eventId: string, leaseToken: string): Promise<boolean> {
    const result = await this.prisma.outboxEvent.updateMany({
      where: { id: eventId, status: 'PROCESSING', lockedBy: leaseToken, leaseExpiresAt: { gt: new Date() } },
      data: { status: 'DELIVERED', deliveredAt: new Date(), lockedAt: null, leaseExpiresAt: null, lockedBy: null, lastError: null },
    });
    return result.count === 1;
  }

  // Permanent contract failures must not consume transient retry attempts.
  // Lease fencing still applies so an expired worker cannot dead-letter a reclaimed event.
  async markDeadLetter(eventId: string, leaseToken: string, reasonCode = 'UnsupportedSchemaVersion'): Promise<boolean> {
    if (!/^[A-Z][A-Za-z0-9]{0,79}$/.test(reasonCode)) throw new Error('Invalid dead-letter reason code');
    const result = await this.prisma.outboxEvent.updateMany({
      where: { id: eventId, status: 'PROCESSING', lockedBy: leaseToken, leaseExpiresAt: { gt: new Date() } },
      data: {
        status: 'DEAD_LETTER', lockedAt: null, leaseExpiresAt: null, lockedBy: null,
        lastError: reasonCode + ': manual review required',
      },
    });
    return result.count === 1;
  }

  async markFailed(eventId: string, leaseToken: string, error: unknown): Promise<OutboxStatus | null> {
    const event = await this.prisma.outboxEvent.findFirst({
      where: { id: eventId, status: 'PROCESSING', lockedBy: leaseToken, leaseExpiresAt: { gt: new Date() } }, select: { attempts: true },
    });
    if (!event) return null;
    const dead = event.attempts >= MAX_ATTEMPTS;
    const errorName = error instanceof Error ? error.name : 'Error';
    const message = /^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(errorName) ? errorName + ': delivery failed' : 'Delivery failed';
    const result = await this.prisma.outboxEvent.updateMany({
      where: { id: eventId, status: 'PROCESSING', lockedBy: leaseToken, leaseExpiresAt: { gt: new Date() } },
      data: { status: dead ? 'DEAD_LETTER' : 'PENDING', availableAt: new Date(Date.now() + retryDelayMs(event.attempts)),
        lockedAt: null, leaseExpiresAt: null, lockedBy: null, lastError: message },
    });
    return result.count === 1 ? (dead ? 'DEAD_LETTER' : 'PENDING') : null;
  }

  /**
   * Claims delivery work for one consumer without consulting or mutating the
   * global OutboxEvent status. A primary handler may therefore finish the
   * source event while this consumer remains independently pending.
   */
  async claimConsumerBatch(
    workerId: string,
    consumerName: string,
    eventTypes: string[],
    requestedLimit = 25,
    leaseSeconds = 60,
  ): Promise<Array<ClaimedOutboxEvent & { consumerLeaseToken: string }>> {
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(workerId)) throw new Error('Invalid workerId');
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(consumerName)) throw new Error('Invalid consumerName');
    if (eventTypes.length === 0) return [];
    if (eventTypes.some((type) => !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(type))) throw new Error('Invalid event type filter');
    const limit = Math.max(1, Math.min(MAX_BATCH_SIZE, Math.floor(requestedLimit)));
    const lease = Math.max(10, Math.min(MAX_LEASE_SECONDS, Math.floor(leaseSeconds)));
    const leaseToken = workerId.slice(0, 60) + ':' + randomUUID();
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `INSERT INTO outbox_consumer_deliveries (consumer_name, event_id, status, available_at)
         SELECT $1, event.id, 'PENDING', NOW()
         FROM outbox_events AS event
         WHERE event.event_type = ANY($2::text[])
           AND NOT EXISTS (SELECT 1 FROM outbox_consumer_deliveries AS existing
             WHERE existing.consumer_name = $1 AND existing.event_id = event.id)
           AND NOT EXISTS (SELECT 1 FROM consumer_inbox AS inbox
             WHERE inbox.consumer_name = $1 AND inbox.event_id = event.id)
         ORDER BY event.occurred_at ASC, event.created_at ASC
         LIMIT $3
         ON CONFLICT (consumer_name, event_id) DO NOTHING`,
        consumerName, eventTypes, Math.min(MAX_BATCH_SIZE, limit * 4),
      );
      // A committed ConsumerInbox row proves the consumer side effect committed;
      // reconcile a crash between that commit and the delivery acknowledgement.
      await tx.$executeRawUnsafe(
        `UPDATE outbox_consumer_deliveries AS delivery
         SET status = 'DELIVERED', delivered_at = COALESCE(delivery.delivered_at, NOW()),
             locked_at = NULL, lease_expires_at = NULL, locked_by = NULL, last_error = NULL
         FROM outbox_events AS event
         WHERE event.id = delivery.event_id AND event.event_type = ANY($2::text[])
           AND delivery.consumer_name = $1
           AND EXISTS (SELECT 1 FROM consumer_inbox AS inbox
             WHERE inbox.consumer_name = delivery.consumer_name AND inbox.event_id = delivery.event_id)`,
        consumerName, eventTypes,
      );
      await tx.$executeRawUnsafe(
        `UPDATE outbox_consumer_deliveries AS delivery
         SET status = 'DEAD_LETTER', locked_at = NULL, lease_expires_at = NULL,
             locked_by = NULL, last_error = 'AttemptsExhaustedAfterLeaseExpiry'
         FROM outbox_events AS event
         WHERE delivery.event_id = event.id AND delivery.consumer_name = $1
           AND event.event_type = ANY($2::text[])
           AND delivery.status = 'PROCESSING' AND delivery.attempts >= $3
           AND delivery.lease_expires_at <= NOW()`,
        consumerName, eventTypes, MAX_ATTEMPTS,
      );
      return tx.$queryRawUnsafe<Array<ClaimedOutboxEvent & { consumerLeaseToken: string }>>(
        `WITH candidates AS (
          SELECT delivery.consumer_name, delivery.event_id
          FROM outbox_consumer_deliveries AS delivery
          JOIN outbox_events AS event ON event.id = delivery.event_id
          WHERE delivery.consumer_name = $1
            AND event.event_type = ANY($5::text[])
            AND (
              (delivery.status = 'PENDING' AND delivery.available_at <= NOW())
              OR (delivery.status = 'PROCESSING' AND delivery.lease_expires_at <= NOW())
            )
            AND NOT EXISTS (
              SELECT 1 FROM consumer_inbox AS inbox
              WHERE inbox.consumer_name = delivery.consumer_name AND inbox.event_id = delivery.event_id
            )
            AND NOT EXISTS (
              SELECT 1 FROM outbox_events AS prior
              WHERE prior.aggregate_type = event.aggregate_type
                AND prior.aggregate_id = event.aggregate_id
                AND prior.aggregate_version < event.aggregate_version
                AND prior.event_type = ANY($5::text[])
                AND NOT EXISTS (
                  SELECT 1 FROM consumer_inbox AS prior_inbox
                  WHERE prior_inbox.consumer_name = delivery.consumer_name AND prior_inbox.event_id = prior.id
                )
            )
          ORDER BY event.occurred_at ASC, event.created_at ASC
          LIMIT $4 FOR UPDATE OF delivery SKIP LOCKED
        )
        UPDATE outbox_consumer_deliveries AS delivery
        SET status = 'PROCESSING', attempts = delivery.attempts + 1,
            locked_at = NOW(), lease_expires_at = NOW() + ($3 * INTERVAL '1 second'),
            locked_by = $2, last_error = NULL
        FROM candidates, outbox_events AS event
        WHERE delivery.consumer_name = candidates.consumer_name
          AND delivery.event_id = candidates.event_id
          AND event.id = delivery.event_id
        RETURNING event.id, event.event_type AS "eventType", event.schema_version AS "schemaVersion",
          event.occurred_at AS "occurredAt", event.aggregate_type AS "aggregateType",
          event.aggregate_id AS "aggregateId", event.aggregate_version AS "aggregateVersion",
          event.branch_id AS "branchId", event.currency, event.payload,
          delivery.attempts, delivery.locked_by AS "consumerLeaseToken",
          delivery.lease_expires_at AS "leaseExpiresAt",
          delivery.locked_by AS "leaseToken"`,
        consumerName, leaseToken, lease, limit, eventTypes,
      );
    });
  }

  async markConsumerDelivered(consumerName: string, eventId: string, leaseToken: string): Promise<boolean> {
    const result = await this.prisma.$executeRaw`
      UPDATE outbox_consumer_deliveries
      SET status = 'DELIVERED', delivered_at = NOW(), locked_at = NULL,
          lease_expires_at = NULL, locked_by = NULL, last_error = NULL
      WHERE consumer_name = ${consumerName} AND event_id = ${eventId}::uuid
        AND status = 'PROCESSING' AND locked_by = ${leaseToken}
        AND lease_expires_at > NOW()
    `;
    return result === 1;
  }

  async markConsumerDeadLetter(consumerName: string, eventId: string, leaseToken: string, reasonCode: string): Promise<boolean> {
    if (!/^[A-Z][A-Za-z0-9]{0,79}$/.test(reasonCode)) throw new Error('Invalid dead-letter reason code');
    const result = await this.prisma.$executeRaw`
      UPDATE outbox_consumer_deliveries
      SET status = 'DEAD_LETTER', locked_at = NULL, lease_expires_at = NULL,
          locked_by = NULL, last_error = ${reasonCode}
      WHERE consumer_name = ${consumerName} AND event_id = ${eventId}::uuid
        AND status = 'PROCESSING' AND locked_by = ${leaseToken}
        AND lease_expires_at > NOW()
    `;
    return result === 1;
  }

  async markConsumerFailed(consumerName: string, eventId: string, leaseToken: string, error: unknown): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ attempts: number }>>`
        SELECT attempts FROM outbox_consumer_deliveries
        WHERE consumer_name = ${consumerName} AND event_id = ${eventId}::uuid
          AND status = 'PROCESSING' AND locked_by = ${leaseToken}
          AND lease_expires_at > NOW()
        FOR UPDATE
      `;
      if (rows.length === 0) return false;
      const attempts = rows[0].attempts;
      const dead = attempts >= MAX_ATTEMPTS;
      const errorName = error instanceof Error ? error.name : 'Error';
      const safeName = /^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(errorName) ? errorName : 'Error';
      const delay = retryDelayMs(attempts);
      const result = await tx.$executeRaw`
        UPDATE outbox_consumer_deliveries
        SET status = ${dead ? 'DEAD_LETTER' : 'PENDING'},
            available_at = ${new Date(Date.now() + delay)},
            locked_at = NULL, lease_expires_at = NULL, locked_by = NULL,
            last_error = ${safeName}
        WHERE consumer_name = ${consumerName} AND event_id = ${eventId}::uuid
          AND status = 'PROCESSING' AND locked_by = ${leaseToken}
          AND lease_expires_at > NOW()
      `;
      return result === 1;
    });
  }

  // Dead-letter replay is owner-only and audited in the same transaction as the state change.
  async replayDeadLetter(
    eventId: string,
    actor: { userId: string; roles: string[] },
    reasonCode: 'PROVIDER_RECOVERED' | 'CONFIGURATION_FIXED' | 'OPERATOR_REVIEWED',
  ): Promise<boolean> {
    if (!actor.userId || !actor.roles.includes('OWNER')) throw new ForbiddenException('Only an owner may replay dead-letter events');
    if (!['PROVIDER_RECOVERED', 'CONFIGURATION_FIXED', 'OPERATOR_REVIEWED'].includes(reasonCode)) {
      throw new BadRequestException('A valid replay reason code is required');
    }
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.outboxEvent.findFirst({
        where: { id: eventId, status: 'DEAD_LETTER' },
        select: { eventType: true, aggregateType: true, aggregateId: true, branchId: true },
      });
      if (!event) return false;
      const result = await tx.outboxEvent.updateMany({
        where: { id: eventId, status: 'DEAD_LETTER' },
        data: {
          status: 'PENDING', attempts: 0, replayCount: { increment: 1 }, availableAt: new Date(),
          lockedAt: null, leaseExpiresAt: null, lockedBy: null, lastError: null,
        },
      });
      if (result.count !== 1) return false;
      await this.audit.record({
        action: 'OUTBOX_DEAD_LETTER_REPLAYED',
        entity: 'outbox_event',
        entityId: eventId,
        actorUserId: actor.userId,
        actorRoles: actor.roles,
        branchId: event.branchId,
        data: { eventType: event.eventType, aggregateType: event.aggregateType, aggregateId: event.aggregateId, reasonCode },
      }, tx);
      return true;
    });
  }

  async replayConsumerDeadLetter(
    eventId: string,
    consumerName: string,
    actor: { userId: string; roles: string[] },
    reasonCode: 'PROVIDER_RECOVERED' | 'CONFIGURATION_FIXED' | 'OPERATOR_REVIEWED',
  ): Promise<boolean> {
    if (!actor.userId || !actor.roles.includes('OWNER')) throw new ForbiddenException('Only an owner may replay dead-letter deliveries');
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(consumerName)) throw new BadRequestException('Invalid consumerName');
    if (!['PROVIDER_RECOVERED', 'CONFIGURATION_FIXED', 'OPERATOR_REVIEWED'].includes(reasonCode)) {
      throw new BadRequestException('A valid replay reason code is required');
    }
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.$queryRaw<Array<{
        eventType: string; aggregateType: string; aggregateId: string; branchId: string | null;
      }>>`
        SELECT event.event_type AS "eventType", event.aggregate_type AS "aggregateType",
          event.aggregate_id AS "aggregateId", event.branch_id AS "branchId"
        FROM outbox_consumer_deliveries AS delivery
        JOIN outbox_events AS event ON event.id = delivery.event_id
        WHERE delivery.consumer_name = ${consumerName} AND delivery.event_id = ${eventId}::uuid
          AND delivery.status = 'DEAD_LETTER'
        FOR UPDATE OF delivery
      `;
      if (delivery.length === 0) return false;
      const updated = await tx.$executeRaw`
        UPDATE outbox_consumer_deliveries
        SET status = 'PENDING', attempts = 0, available_at = NOW(),
            locked_at = NULL, lease_expires_at = NULL, locked_by = NULL, last_error = NULL
        WHERE consumer_name = ${consumerName} AND event_id = ${eventId}::uuid
          AND status = 'DEAD_LETTER'
      `;
      if (updated !== 1) return false;
      await this.audit.record({
        action: 'OUTBOX_CONSUMER_DEAD_LETTER_REPLAYED',
        entity: 'outbox_consumer_delivery',
        entityId: eventId,
        actorUserId: actor.userId,
        actorRoles: actor.roles,
        branchId: delivery[0].branchId,
        data: {
          consumerName, eventType: delivery[0].eventType,
          aggregateType: delivery[0].aggregateType, aggregateId: delivery[0].aggregateId, reasonCode,
        },
      }, tx);
      return true;
    });
  }

  // Inbox insert and consumer database effects must share this transaction.
  async processOnce<T>(consumerName: string, eventId: string, handler: (tx: Db) => Promise<T>): Promise<{ duplicate: boolean; result?: T }> {
    if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(consumerName)) throw new Error('Invalid consumerName');
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.consumerInbox.create({ data: { id: randomUUID(), consumerName, eventId } });
        return handler(tx);
      });
      return { duplicate: false, result };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const exists = await this.prisma.consumerInbox.findUnique({
          where: { consumerName_eventId: { consumerName, eventId } }, select: { id: true },
        });
        if (exists) return { duplicate: true };
      }
      throw error;
    }
  }
}
