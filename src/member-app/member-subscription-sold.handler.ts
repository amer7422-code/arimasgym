import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { OutboxHandlerRegistry, OutboxPermanentError, type OutboxEventHandler } from '../events/outbox-handler.registry';
import { OutboxService, type ClaimedOutboxEvent } from '../events/outbox.service';

export const MEMBER_SUBSCRIPTION_SOLD_EVENT = 'membership.subscription.sold';
export const MEMBER_SUBSCRIPTION_SOLD_CONSUMER = 'member-in-app-subscription-sold-v1';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT_PATTERN = /^\d{1,10}(?:\.\d{1,2})?$/;

interface SubscriptionSoldPayload {
  subscriptionId: string;
  memberId: string;
  branchId: string;
  currency: string;
}

function invalidPayload(): never {
  throw new OutboxPermanentError('InvalidSubscriptionSoldPayload');
}

function parsePayload(value: Prisma.JsonValue): SubscriptionSoldPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidPayload();
  const payload = value as Record<string, Prisma.JsonValue>;
  const subscriptionId = payload.subscriptionId;
  const memberId = payload.memberId;
  const branchId = payload.branchId;
  const invoiceId = payload.invoiceId;
  const amount = payload.amount;
  const currency = payload.currency;
  if (
    typeof subscriptionId !== 'string' || !UUID_PATTERN.test(subscriptionId) ||
    typeof memberId !== 'string' || !UUID_PATTERN.test(memberId) ||
    typeof branchId !== 'string' || !UUID_PATTERN.test(branchId) ||
    (invoiceId !== null && (typeof invoiceId !== 'string' || !UUID_PATTERN.test(invoiceId))) ||
    typeof amount !== 'string' || !AMOUNT_PATTERN.test(amount) ||
    typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)
  ) return invalidPayload();
  return { subscriptionId, memberId, branchId, currency };
}

@Injectable()
export class MemberSubscriptionSoldHandler implements OutboxEventHandler, OnModuleInit {
  constructor(
    private readonly outbox: OutboxService,
    private readonly registry: OutboxHandlerRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(MEMBER_SUBSCRIPTION_SOLD_EVENT, this);
  }

  async handle(event: ClaimedOutboxEvent): Promise<void> {
    if (
      event.eventType !== MEMBER_SUBSCRIPTION_SOLD_EVENT ||
      event.schemaVersion !== 1 ||
      event.aggregateType !== 'subscription'
    ) throw new OutboxPermanentError('InvalidSubscriptionSoldEnvelope');

    const payload = parsePayload(event.payload);
    if (event.aggregateId !== payload.subscriptionId || event.branchId !== payload.branchId || event.currency !== payload.currency) {
      throw new OutboxPermanentError('InvalidSubscriptionSoldEnvelope');
    }

    await this.outbox.processOnce(MEMBER_SUBSCRIPTION_SOLD_CONSUMER, event.id, async (tx) => {
      // Establish the immutable activation boundary once, in the same transaction
      // as the inbox marker. Concurrent workers converge on the first committed row.
      const activationInsert = await tx.featureActivation.createMany({
        data: [{ key: 'NOT-002', activatedAt: new Date() }],
        skipDuplicates: true,
      });
      const activation = await tx.featureActivation.findUnique({
        where: { key: 'NOT-002' },
        select: { activatedAt: true },
      });
      if (!activation) throw new Error('NOT002ActivationCutoffUnavailable');

      if (activationInsert.count === 1) {
        await tx.auditLog.create({
          data: {
            action: 'MEMBER_NOTIFICATIONS_ACTIVATED',
            entity: 'feature_activation',
            entityId: 'NOT-002',
            actorRoles: ['SYSTEM'],
            data: {
              consumerName: MEMBER_SUBSCRIPTION_SOLD_CONSUMER,
              activatedAt: activation.activatedAt.toISOString(),
              cutoffField: 'OutboxEvent.occurredAt',
            },
          },
        });
      }

      if (event.occurredAt < activation.activatedAt) {
        // The inbox row already exists in this transaction. Marking it SKIPPED
        // commits the acknowledgement without creating a member-facing notice.
        await tx.consumerInbox.update({
          where: {
            consumerName_eventId: {
              consumerName: MEMBER_SUBSCRIPTION_SOLD_CONSUMER,
              eventId: event.id,
            },
          },
          data: { outcome: 'SKIPPED' },
        });
        return;
      }

      const member = await tx.member.findUnique({ where: { id: payload.memberId }, select: { id: true } });
      if (!member) throw new OutboxPermanentError('NotificationMemberMissing');
      await tx.memberNotification.create({
        data: {
          memberId: member.id,
          sourceEventId: event.id,
          category: 'MEMBERSHIP',
          contentKey: MEMBER_SUBSCRIPTION_SOLD_EVENT,
          branchId: payload.branchId,
          createdAt: event.occurredAt,
        },
      });
    });
  }
}
