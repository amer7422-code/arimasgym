import { ConflictException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { InviteRatingDto } from './members.dto';
import type { InviteRatingPageResponse } from './leads.response';

// SUB-INVITES-02: the guest's rating of an invitation visit. The door gives the lead a one-use token when the guest
// comes in; the INVITE_RATING WhatsApp automation (off until the owner turns it on) sends the guest a link with it.
// The page needs no sign-in: the token is the key, it rates that one visit once, and it stops working 30 days after
// the visit. The page shows the guest's first name, the club and the branch, nothing else.

export const RATING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,48}$/;
const RATING_DAYS = 30;
export const RATING_GYM_NAME = 'ARIMAS GYM';

export function newRatingToken(): string {
  return randomBytes(24).toString('base64url');
}

// The rating page's address, on the club's own site (the first CORS origin), or null when none is set.
export function ratingLink(origins: readonly string[], token: string): string | null {
  const origin = origins[0];
  return origin ? `${origin}/#/rate/${token}` : null;
}

@Injectable()
export class InviteRatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async find(db: Prisma.TransactionClient | PrismaService, token: string) {
    if (!RATING_TOKEN_PATTERN.test(token)) throw new NotFoundException('This rating link is not valid');
    const lead = await db.lead.findUnique({
      where: { ratingToken: token },
      select: { id: true, fullName: true, branchId: true, inviteUsedAt: true, ratedAt: true, branch: { select: { name: true } } },
    });
    if (!lead || !lead.inviteUsedAt) throw new NotFoundException('This rating link is not valid');
    if (Date.now() - lead.inviteUsedAt.getTime() > RATING_DAYS * 86_400_000) throw new GoneException('This rating link has ended');
    return lead;
  }

  async page(token: string): Promise<InviteRatingPageResponse> {
    const lead = await this.find(this.prisma, token);
    return {
      gymName: RATING_GYM_NAME,
      branchName: lead.branch.name,
      guestFirstName: lead.fullName.trim().split(/\s+/)[0] ?? '',
      rated: lead.ratedAt !== null,
    };
  }

  async rate(token: string, dto: InviteRatingDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const found = await this.find(tx, token);
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "leads" WHERE "id" = CAST(${found.id} AS uuid) FOR UPDATE`);
      const lead = await tx.lead.findUniqueOrThrow({ where: { id: found.id }, select: { ratedAt: true } });
      if (lead.ratedAt) throw new ConflictException('This visit was already rated');
      const comment = dto.comment?.trim() || null;
      await tx.lead.update({ where: { id: found.id }, data: { ratingScore: dto.score, ratingComment: comment, ratedAt: new Date() } });
      await this.audit.record({ action: 'LEAD_VISIT_RATED', entity: 'lead', entityId: found.id, branchId: found.branchId, data: { score: dto.score, withComment: comment !== null } }, tx);
    });
  }
}
