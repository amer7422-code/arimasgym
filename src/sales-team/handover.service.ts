import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { pageResult, pageWindow } from "../common/pagination";
import { OutboxService } from "../events/outbox.service";
import { PrismaService } from "../prisma/prisma.service";
import { sellersAt } from "../targets/sellers";
import type { HandOverDto, HandoverListDto } from "./sales-team.dto";
import type {
  HandoverHolder,
  HandoverListResponse,
  HandoverOptionsResponse,
  HandOverResponse,
  HandoverRow,
  SalesPerson,
} from "./sales-team.response";
import { chunksOf, shareOut } from "./sales-team.rules";

// SALES-TEAM-01: a seller's customers given to other sellers in one step, when somebody leaves, moves or has too many. Three
// things can go, each on its own: the subscriptions they sold here that are not cancelled, their open leads, and their open
// follow-ups with members.
//
// It moves who looks after a customer and no money. The sale stays with whoever made it (SOLD_BY in seller-sales.ts), and
// so does the commission on what was collected until then (commission-events.ts). What is collected, renewed or followed
// up from then on is the new seller's. Correcting a wrong seller on one subscription is something else, and stays where it
// was, in the member's file.

type Tx = Prisma.TransactionClient;
const OPEN_LEAD: Prisma.LeadWhereInput = {
  status: { in: ["NEW", "CONTACTED", "TRIAL"] },
};
const NAME = { select: { id: true, fullName: true, phone: true } } as const;
type NamedUser = { id: string; fullName: string | null; phone: string };
const personOf = (user: NamedUser): SalesPerson => ({
  id: user.id,
  name: user.fullName ?? user.phone,
});

const WITH_NAMES = {
  from: NAME,
  to: NAME,
  createdBy: NAME,
} satisfies Prisma.SellerHandoverInclude;
type Saved = Prisma.SellerHandoverGetPayload<{ include: typeof WITH_NAMES }>;

@Injectable()
export class HandoverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /** Who has something to hand over at the branch, and who can take it. */
  async options(
    actor: StaffContext,
    branchId: string,
  ): Promise<HandoverOptionsResponse> {
    assertBranch(actor, branchId);
    const [sellers, held, leads, followUps] = await Promise.all([
      sellersAt(this.prisma, branchId),
      this.prisma.$queryRaw<
        { userId: string; subscriptions: number; members: number }[]
      >`
        SELECT s."seller_id"::text AS "userId", COUNT(*)::int AS "subscriptions", COUNT(DISTINCT s."member_id")::int AS "members"
          FROM "subscriptions" s
         WHERE s."sold_at_branch_id" = ${branchId}::uuid AND s."seller_id" IS NOT NULL AND s."status" <> 'CANCELLED'
         GROUP BY s."seller_id"`,
      this.prisma.lead.groupBy({
        by: ["assignedToId"],
        where: { branchId, assignedToId: { not: null }, ...OPEN_LEAD },
        _count: { _all: true },
      }),
      this.prisma.memberFollowUp.groupBy({
        by: ["assignedToId"],
        where: { branchId, assignedToId: { not: null }, status: "OPEN" },
        _count: { _all: true },
      }),
    ]);
    const holders = new Map<string, Omit<HandoverHolder, "person" | "sells">>();
    const holder = (id: string) => {
      const found = holders.get(id) ?? {
        subscriptions: 0,
        members: 0,
        openLeads: 0,
        openFollowUps: 0,
      };
      holders.set(id, found);
      return found;
    };
    for (const { userId, subscriptions, members } of held)
      Object.assign(holder(userId), { subscriptions, members });
    for (const row of leads)
      if (row.assignedToId)
        holder(row.assignedToId).openLeads = row._count._all;
    for (const row of followUps)
      if (row.assignedToId)
        holder(row.assignedToId).openFollowUps = row._count._all;
    const names = await this.prisma.user.findMany({
      where: { id: { in: [...holders.keys()] } },
      ...NAME,
    });
    const selling = new Set(sellers.map((one) => one.id));
    return {
      branchId,
      holders: names
        .map((user) => ({
          person: personOf(user),
          sells: selling.has(user.id),
          ...holder(user.id),
        }))
        .sort(
          (a, b) =>
            Number(a.sells) - Number(b.sells) ||
            (a.person.name ?? "").localeCompare(b.person.name ?? "", "ar"),
        ),
      receivers: sellers.map(({ id, name, context }) => ({
        person: { id, name },
        takesLeads: hasPermission(context, "lead.manage", branchId),
        takesFollowUps: hasPermission(
          context,
          "member.followup.manage",
          branchId,
        ),
      })),
    };
  }

  async handOver(
    actor: StaffContext,
    dto: HandOverDto,
  ): Promise<HandOverResponse> {
    assertBranch(actor, dto.branchId);
    if (dto.toUserIds.includes(dto.fromUserId))
      throw new BadRequestException("Choose somebody else to take over");
    const ids = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`seller-handover:${dto.branchId}`}, 0))) AS "handover_lock"`;
        await this.assertReceivers(tx, dto);
        return this.move(tx, actor, dto);
      },
      { timeout: 60_000 },
    );
    const rows = await this.prisma.sellerHandover.findMany({
      where: { id: { in: ids } },
      include: WITH_NAMES,
    });
    return { handovers: rows.map(view) };
  }

  /** The handovers of the branch, the newest first. */
  async list(
    actor: StaffContext,
    q: HandoverListDto,
  ): Promise<HandoverListResponse> {
    assertBranch(actor, q.branchId);
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = { branchId: q.branchId };
    const [rows, total] = await Promise.all([
      this.prisma.sellerHandover.findMany({
        where,
        include: WITH_NAMES,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
      this.prisma.sellerHandover.count({ where }),
    ]);
    return pageResult(rows.map(view), total, page, pageSize);
  }

  /** Whoever takes over sells here, and works on the leads and the follow-ups that come with it. */
  private async assertReceivers(tx: Tx, dto: HandOverDto): Promise<void> {
    const sellers = await sellersAt(tx, dto.branchId);
    for (const id of dto.toUserIds) {
      const found = sellers.find((one) => one.id === id);
      if (!found)
        throw new BadRequestException(
          "Customers can only go to somebody who sells at this branch",
        );
      const lacks = (code: "lead.manage" | "member.followup.manage") =>
        !hasPermission(found.context, code, dto.branchId);
      if (dto.parts.includes("LEADS") && lacks("lead.manage"))
        throw new BadRequestException(
          `${found.name} does not work on the leads of this branch`,
        );
      if (dto.parts.includes("FOLLOW_UPS") && lacks("member.followup.manage"))
        throw new BadRequestException(
          `${found.name} does not work on the follow-ups of this branch`,
        );
    }
  }

  private async move(
    tx: Tx,
    actor: StaffContext,
    dto: HandOverDto,
  ): Promise<string[]> {
    const { branchId, fromUserId, toUserIds, parts } = dto;
    // Locked before anything moves, so a sale or a call that is being recorded now is either in it or after it.
    const subscriptions = parts.includes("SUBSCRIPTIONS")
      ? await tx.$queryRaw<{ id: string; memberId: string }[]>`
          SELECT "id"::text AS "id", "member_id"::text AS "memberId" FROM "subscriptions"
           WHERE "sold_at_branch_id" = ${branchId}::uuid AND "seller_id" = ${fromUserId}::uuid AND "status" <> 'CANCELLED'
           ORDER BY "id" FOR UPDATE`
      : [];
    const leads = parts.includes("LEADS")
      ? await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"::text AS "id" FROM "leads"
           WHERE "branch_id" = ${branchId}::uuid AND "assigned_to_id" = ${fromUserId}::uuid AND "status" IN ('NEW', 'CONTACTED', 'TRIAL')
           ORDER BY "id" FOR UPDATE`
      : [];
    const followUps = parts.includes("FOLLOW_UPS")
      ? await tx.$queryRaw<{ id: string; memberId: string }[]>`
          SELECT "id"::text AS "id", "member_id"::text AS "memberId" FROM "member_follow_ups"
           WHERE "branch_id" = ${branchId}::uuid AND "assigned_to_id" = ${fromUserId}::uuid AND "status" = 'OPEN'
           ORDER BY "id" FOR UPDATE`
      : [];
    // The steps that open a follow-up by themselves go on with whoever takes the person.
    const runs = await tx.followUpRun.findMany({
      where: { branchId, assignedToId: fromUserId, status: "RUNNING" },
      select: { id: true, memberId: true, leadId: true },
    });
    const memberRuns = parts.includes("FOLLOW_UPS")
      ? runs.flatMap(({ id, memberId }) => (memberId ? [{ id, memberId }] : []))
      : [];
    if (subscriptions.length + leads.length + followUps.length === 0)
      throw new ConflictException("There is nothing of theirs to hand over");

    const memberTo = shareOut(
      [...subscriptions, ...followUps, ...memberRuns].map(
        (one) => one.memberId,
      ),
      toUserIds,
    );
    const leadTo = shareOut(
      leads.map((one) => one.id),
      toUserIds,
    );
    const ids: string[] = [];
    for (const toUserId of toUserIds) {
      const ofMember = <T extends { id: string; memberId: string }>(
        list: readonly T[],
      ) =>
        list.flatMap((one) =>
          memberTo.get(one.memberId) === toUserId ? [one.id] : [],
        );
      const mine = {
        subscriptions: ofMember(subscriptions),
        leads: leads.flatMap(({ id }) =>
          leadTo.get(id) === toUserId ? [id] : [],
        ),
        followUps: ofMember(followUps),
      };
      const given = { assignedToId: toUserId };
      for (const some of chunksOf([
        ...ofMember(memberRuns),
        ...runs.flatMap(({ id, leadId }) =>
          leadId && leadTo.get(leadId) === toUserId ? [id] : [],
        ),
      ]))
        await tx.followUpRun.updateMany({
          where: { id: { in: some } },
          data: given,
        });
      // More receivers than customers: whoever takes nothing leaves no row.
      if (
        mine.subscriptions.length +
          mine.leads.length +
          mine.followUps.length ===
        0
      )
        continue;
      const saved = await tx.sellerHandover.create({
        data: {
          branchId,
          fromUserId,
          toUserId,
          reason: dto.reason,
          subscriptions: mine.subscriptions.length,
          leads: mine.leads.length,
          followUps: mine.followUps.length,
          createdById: actor.userId,
        },
        select: { id: true },
      });
      ids.push(saved.id);
      for (const some of chunksOf(mine.subscriptions)) {
        await tx.sellerHandoverSubscription.createMany({
          data: some.map((subscriptionId) => ({
            handoverId: saved.id,
            subscriptionId,
          })),
        });
        await tx.subscription.updateMany({
          where: { id: { in: some } },
          data: { sellerId: toUserId },
        });
      }
      for (const some of chunksOf(mine.leads))
        await tx.lead.updateMany({ where: { id: { in: some } }, data: given });
      for (const some of chunksOf(mine.followUps))
        await tx.memberFollowUp.updateMany({
          where: { id: { in: some } },
          data: given,
        });
      for (const leadId of mine.leads)
        await this.outbox.append(tx, {
          eventType: "crm.lead.assigned",
          aggregateType: "lead",
          aggregateId: leadId,
          branchId,
          payload: {
            leadId,
            branchId,
            previousAssignedToId: fromUserId,
            assignedToId: toUserId,
          },
        });
      await this.audit.record(
        {
          action: "SELLER_HANDOVER",
          entity: "seller_handover",
          entityId: saved.id,
          actorUserId: actor.userId,
          branchId,
          data: {
            from: fromUserId,
            to: toUserId,
            reason: dto.reason,
            subscriptions: mine.subscriptions.length,
            leads: mine.leads.length,
            followUps: mine.followUps.length,
          },
        },
        tx,
      );
    }
    return ids;
  }
}

const view = (row: Saved): HandoverRow => ({
  id: row.id,
  from: personOf(row.from),
  to: personOf(row.to),
  reason: row.reason,
  subscriptions: row.subscriptions,
  leads: row.leads,
  followUps: row.followUps,
  by: personOf(row.createdBy),
  at: row.createdAt.toISOString(),
});
