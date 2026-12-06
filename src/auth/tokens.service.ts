import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Prisma, TokenAudience } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export const STAFF_AUDIENCE = 'staff';
export const MEMBER_AUDIENCE = 'member';

export interface AccessTokenPayload {
  sub: string;
  staffAuthVersion?: number;
}

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
type TokenDb = Pick<Prisma.TransactionClient, 'refreshToken' | 'staffAssignment' | 'member' | 'user'>;

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  issueForNewLogin(userId: string, audience: TokenAudience, db: TokenDb = this.prisma): Promise<TokenPair> {
    return this.issue(userId, audience, randomUUID(), db);
  }

  private async auditActor(userId: string, audience: TokenAudience, db: TokenDb) {
    if (audience === 'MEMBER') {
      const member = await db.member.findUnique({ where: { userId }, select: { homeBranchId: true } });
      return { actorRoles: ['MEMBER'], branchId: member?.homeBranchId ?? null };
    }
    const assignments = await db.staffAssignment.findMany({ where: { userId }, select: { role: true, branchId: true } });
    return {
      actorRoles: assignments.map((assignment) => assignment.role),
      branchId: assignments.find((assignment) => assignment.branchId !== null)?.branchId ?? null,
    };
  }

  // Rotation: the presented token is spent and a new one is issued in the same family.
  // A spent token presented again means it leaked, so the whole family is revoked.
  async rotate(presented: string, audience: TokenAudience): Promise<TokenPair> {
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(presented) } });
    if (!record || record.revokedAt || record.audience !== audience) throw new UnauthorizedException();

    if (record.rotatedAt) {
      await this.prisma.$transaction(async (tx) => {
        await this.revokeFamily(record.familyId, tx);
        const actor = await this.auditActor(record.userId, audience, tx);
        await this.audit.record({ action: 'REFRESH_TOKEN_REUSED', entity: 'user', entityId: record.userId, actorUserId: record.userId, ...actor }, tx);
      });
      throw new UnauthorizedException();
    }
    if (record.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException();

    if (!(await this.stillAllowed(record.userId, audience))) {
      await this.prisma.$transaction(async (tx) => {
        await this.revokeFamily(record.familyId, tx);
        const actor = await this.auditActor(record.userId, audience, tx);
        await this.audit.record({
          action: 'REFRESH_SESSION_REVOKED',
          entity: 'user',
          entityId: record.userId,
          actorUserId: record.userId,
          ...actor,
          data: { reason: 'account_not_allowed' },
        }, tx);
      });
      throw new UnauthorizedException();
    }

    // Consume the old token and persist its replacement atomically. If a concurrent
    // refresh already won, revoke the family and audit the reuse in this transaction.
    const pair = await this.prisma.$transaction(async (tx) => {
      const spent = await tx.refreshToken.updateMany({
        where: { id: record.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: new Date() },
      });
      if (spent.count !== 1) {
        await this.revokeFamily(record.familyId, tx);
        const actor = await this.auditActor(record.userId, audience, tx);
        await this.audit.record({ action: 'REFRESH_TOKEN_REUSED', entity: 'user', entityId: record.userId, actorUserId: record.userId, ...actor }, tx);
        return null;
      }
      return this.issue(record.userId, audience, record.familyId, tx);
    });
    if (!pair) throw new UnauthorizedException();
    return pair;
  }

  async revokeByToken(presented: string): Promise<void> {
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(presented) } });
    if (!record || record.revokedAt) return;
    await this.prisma.$transaction(async (tx) => {
      await this.revokeFamily(record.familyId, tx);
      const actor = await this.auditActor(record.userId, record.audience, tx);
      await this.audit.record({
        action: record.audience === 'STAFF' ? 'STAFF_LOGOUT' : 'MEMBER_LOGOUT',
        entity: 'user',
        entityId: record.userId,
        actorUserId: record.userId,
        ...actor,
      }, tx);
    });
  }

  async revokeAllForUser(userId: string, audience?: TokenAudience, db: TokenDb = this.prisma): Promise<void> {
    await db.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(audience ? { audience } : {}) },
      data: { revokedAt: new Date() },
    });
  }

  private async stillAllowed(userId: string, audience: TokenAudience): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, _count: { select: { staffAssignments: true } }, member: { select: { status: true } } },
    });
    if (!user || user.status !== 'ACTIVE') return false;
    return audience === 'STAFF' ? user._count.staffAssignments > 0 : user.member?.status === 'ACTIVE';
  }

  private async revokeFamily(familyId: string, db: TokenDb = this.prisma): Promise<void> {
    await db.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async issue(userId: string, audience: TokenAudience, familyId: string, db: TokenDb = this.prisma): Promise<TokenPair> {
    const user = await db.user.findUnique({ where: { id: userId }, select: { staffAuthVersion: true } });
    if (!user) throw new UnauthorizedException();
    const payload: AccessTokenPayload = audience === 'STAFF'
      ? { sub: userId, staffAuthVersion: user.staffAuthVersion }
      : { sub: userId };
    const accessToken = await this.jwt.signAsync(payload, {
      audience: audience === 'STAFF' ? STAFF_AUDIENCE : MEMBER_AUDIENCE,
      expiresIn: this.env.accessTokenTtlSeconds,
      algorithm: 'HS256',
    });
    const refreshToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.env.refreshTokenTtlDays * DAY_MS);
    await db.refreshToken.create({
      data: { userId, audience, familyId, tokenHash: hashRefreshToken(refreshToken), expiresAt },
    });
    return {
      accessToken,
      accessTokenExpiresIn: this.env.accessTokenTtlSeconds,
      refreshToken,
      refreshTokenExpiresAt: expiresAt.toISOString(),
    };
  }
}
