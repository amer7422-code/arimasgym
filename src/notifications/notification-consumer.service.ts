import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationAudience, type NotificationCategory, type NotificationSeverity, type Prisma } from '@prisma/client';
import { OutboxService } from '../events/outbox.service';
import { PrismaService } from '../prisma/prisma.service';

const CONSUMER_NAME = 'notification-inbox.v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Template {
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  entityType: string;
  memberIdField: string;
}

const TEMPLATES: Record<string, Template> = {
  'membership.subscription.sold': {
    category: 'MEMBERSHIP', severity: 'INFO', title: 'تم تفعيل اشتراكك',
    body: 'تم تسجيل اشتراك جديد بنجاح. يمكنك مراجعة تفاصيله من حسابك.',
    entityType: 'subscription', memberIdField: 'memberId',
  },
  'membership.subscription.frozen': {
    category: 'MEMBERSHIP', severity: 'INFO', title: 'تم تجميد اشتراكك',
    body: 'تم تسجيل تجميد الاشتراك. راجع حسابك لمعرفة التفاصيل.',
    entityType: 'subscription', memberIdField: 'memberId',
  },
  'membership.subscription.unfrozen': {
    category: 'MEMBERSHIP', severity: 'INFO', title: 'تم إعادة تفعيل اشتراكك',
    body: 'تم إنهاء تجميد الاشتراك وتحديث مدته.',
    entityType: 'subscription', memberIdField: 'memberId',
  },
  'membership.subscription.cancelled': {
    category: 'MEMBERSHIP', severity: 'WARNING', title: 'تم إلغاء اشتراكك',
    body: 'تم تسجيل إلغاء الاشتراك. إذا كان ذلك غير متوقع، يرجى التواصل مع إدارة النادي.',
    entityType: 'subscription', memberIdField: 'memberId',
  },
  'finance.payment.collected': {
    category: 'FINANCE', severity: 'INFO', title: 'تم استلام دفعتك',
    body: 'تم تسجيل الدفعة بنجاح. يمكنك مراجعة الإيصال من حسابك.',
    entityType: 'payment', memberIdField: 'memberId',
  },
  'finance.payment.refunded': {
    category: 'FINANCE', severity: 'INFO', title: 'تم تسجيل استرداد',
    body: 'تم تسجيل عملية استرداد على حسابك.',
    entityType: 'payment', memberIdField: 'memberId',
  },
  'finance.invoice.issued': {
    category: 'FINANCE', severity: 'INFO', title: 'صدرت فاتورة جديدة',
    body: 'تم إصدار فاتورة جديدة على حسابك. يمكنك مراجعتها من حسابك.',
    entityType: 'invoice', memberIdField: 'memberId',
  },
  'finance.credit_note.issued': {
    category: 'FINANCE', severity: 'INFO', title: 'صدرت مذكرة دائنة',
    body: 'تم تسجيل مذكرة دائنة على حسابك.',
    entityType: 'credit_note', memberIdField: '',
  },
};

function asRecord(value: Prisma.JsonValue): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid notification event payload');
  return value as Record<string, unknown>;
}

function requiredUuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('Invalid notification event field: ' + field);
  return value;
}

@Injectable()
export class NotificationConsumerService {
  constructor(private readonly prisma: PrismaService, private readonly outbox: OutboxService) {}

  // Deliberately callable only by a future, separately approved dispatcher.
  // This service is registered for dependency injection but no worker invokes it in this phase.
  async processEvent(eventId: string) {
    return this.outbox.processOnce(CONSUMER_NAME, eventId, async (tx) => {
      const event = await tx.outboxEvent.findUnique({
        where: { id: eventId },
        select: { id: true, eventType: true, payload: true, branchId: true, aggregateId: true },
      });
      if (!event) throw new NotFoundException('Outbox event not found');

      const template = TEMPLATES[event.eventType];
      if (!template) return { status: 'ignored' as const };

      const payload = asRecord(event.payload);
      let memberId: string;
      let creditNoteBranchId: string | null = null;
      if (event.eventType === 'finance.credit_note.issued') {
        const invoiceId = requiredUuid(payload.invoiceId, 'invoiceId');
        const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { memberId: true, branchId: true } });
        if (!invoice) throw new Error('Notification invoice reference not found');
        memberId = invoice.memberId;
        creditNoteBranchId = invoice.branchId;
      } else {
        memberId = requiredUuid(payload[template.memberIdField], template.memberIdField);
      }

      const member = await tx.member.findUnique({
        where: { id: memberId },
        select: { userId: true, status: true, homeBranchId: true },
      });
      if (!member || member.status !== 'ACTIVE') return { status: 'skipped' as const };
      // Member accounts are provisioned on first member-app login. Keep the event retryable
      // rather than permanently consuming it before a recipient identity exists.
      if (!member.userId) throw new Error('Member account is not linked yet');

      const preference = await tx.notificationPreference.findUnique({
        where: { userId_channel_category: { userId: member.userId, channel: 'IN_APP', category: template.category } },
        select: { enabled: true },
      });
      if (preference?.enabled === false) return { status: 'suppressed' as const };

      const entityId = event.eventType === 'finance.credit_note.issued'
        ? event.aggregateId
        : requiredUuid(payload[template.entityType === 'payment' ? (event.eventType.endsWith('.refunded') ? 'refundPaymentId' : 'paymentId') : template.entityType === 'invoice' ? 'invoiceId' : 'subscriptionId'], 'entityId');
      const branchId = event.branchId ?? creditNoteBranchId ?? member.homeBranchId;

      await tx.notification.create({
        data: {
          sourceEventId: event.id,
          notificationType: event.eventType,
          category: template.category,
          severity: template.severity,
          locale: 'ar',
          title: template.title,
          body: template.body,
          entityType: template.entityType,
          entityId,
          branchId,
          recipients: {
            create: { userId: member.userId, audience: NotificationAudience.MEMBER, branchId },
          },
        },
      });
      return { status: 'created' as const };
    });
  }
}
