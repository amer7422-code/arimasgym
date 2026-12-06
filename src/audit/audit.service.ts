import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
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

// Append-only (database trigger). Actor, roles and request id are taken from the
// request context when not given. Never put passwords, tokens or full bodies in `data`.
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    const store = currentStore();
    await db.auditLog.create({
      data: {
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        actorUserId: entry.actorUserId ?? store?.staff?.userId ?? null,
        actorRoles: entry.actorRoles ?? store?.staff?.roles ?? (store?.memberId ? ['MEMBER'] : []),
        branchId: entry.branchId ?? null,
        requestId: store?.requestId ?? null,
        data: entry.data,
      },
    });
  }
}
