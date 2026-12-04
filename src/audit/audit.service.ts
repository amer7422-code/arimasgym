import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  actorUserId?: string | null;
  branchId?: string | null;
  data?: Prisma.InputJsonValue;
}

// Append-only: there is no update or delete method on purpose.
// Never put passwords, tokens or full request bodies in `data`.
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        actorUserId: entry.actorUserId ?? null,
        branchId: entry.branchId ?? null,
        data: entry.data,
      },
    });
  }
}
