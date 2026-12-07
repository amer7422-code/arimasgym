import type { Prisma } from '@prisma/client';
import type { PageResult } from '../common/pagination';

export interface AuditLogResponse {
  id: string;
  actorUserId: string | null;
  actorRoles: string[];
  branchId: string | null;
  requestId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  data: Prisma.JsonValue | null;
  createdAt: Date;
}

export type AuditLogPageResponse = PageResult<AuditLogResponse>;
