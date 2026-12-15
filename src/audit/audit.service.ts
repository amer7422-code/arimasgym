import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { actorRolesOf } from '../auth/staff-scope';
import { currentStore } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  actorUserId?: string | null;
  actorRoles?: string[];
  branchId?: string | null;
  data?: Prisma.InputJsonValue;
}

type Db = Pick<Prisma.TransactionClient, 'auditLog'>;
const SENSITIVE_AUDIT_KEY = /(password|passphrase|otp|access.?token|refresh.?token|token.?hash|authorization|secret|credential)/i;

function assertSafeAuditData(value: unknown, path = 'data'): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertSafeAuditData(item, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object' || value instanceof Date) return;
  for (const [key, nested] of Object.entries(value)) {
    if (SENSITIVE_AUDIT_KEY.test(key)) throw new Error(`Sensitive audit field is prohibited: ${path}.${key}`);
    assertSafeAuditData(nested, `${path}.${key}`);
  }
}

// Append-only (database trigger). Actor, roles and request id are taken from the
// request context when not given. Never put passwords, tokens or full bodies in `data`.
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    assertSafeAuditData(entry.data);
    const store = currentStore();
    await db.auditLog.create({
      data: {
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        actorUserId: entry.actorUserId ?? store?.staff?.userId ?? null,
        actorRoles: entry.actorRoles ?? (store?.staff ? actorRolesOf(store.staff) : null) ?? (store?.memberId ? ['MEMBER'] : []),
        branchId: entry.branchId ?? null,
        requestId: store?.requestId ?? null,
        data: entry.data,
      },
    });
  }
}
