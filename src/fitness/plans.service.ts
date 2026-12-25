import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import {
  addDays,
  fromDbDate,
  isDateString,
  localMidnightUtc,
  toDbDate,
  todayIn,
} from "../common/dates";
import { pageResult, pageWindow } from "../common/pagination";
import { PrismaService } from "../prisma/prisma.service";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import {
  checkLines,
  dailyCaloriesOfPlans,
  LINES,
  lineView,
  personNames,
  totalsOf,
  usedIds,
  type Tx,
} from "./fitness.common";
import type {
  CreateFitnessPlanDto,
  ListFitnessPlansDto,
  MembersWithoutPlanDto,
  UpdateFitnessPlanDto,
} from "./fitness.dto";
import type {
  FitnessPlanPageResponse,
  FitnessPlanResponse,
  FitnessPlanSummary,
  MemberAppFitnessPlan,
  MemberFitnessPlansResponse,
  MembersWithoutPlanPageResponse,
  PersonName,
} from "./fitness.response";
import { ENDING_SOON_DAYS, planState, type FitnessKind } from "./fitness.rules";

// FIT-PLANS-01: a member's workout and meal plans.
//
// Who may: fitness.plan.read sees the plans of the branch's members and fitness.plan.manage writes them. A trainer with
// fitness.plan.own does both for their own members only: those with a running subscription that names them as trainer.
// A member has at most one running plan of each kind; giving another ends the first, and only when the caller says so.
// An ended plan is kept as it was and never changes again.

const SUMMARY = {
  id: true,
  kind: true,
  name: true,
  goal: true,
  days: true,
  startsOn: true,
  endsOn: true,
  status: true,
  subscriptionId: true,
  createdById: true,
  createdAt: true,
  endedAt: true,
  member: { select: { id: true, memberNo: true, fullName: true } },
  _count: { select: { items: true } },
} satisfies Prisma.MemberFitnessPlanSelect;
type SummaryRow = Prisma.MemberFitnessPlanGetPayload<{
  select: typeof SUMMARY;
}>;

const ORDER: Prisma.MemberFitnessPlanOrderByWithRelationInput[] = [
  { startsOn: "desc" },
  { createdAt: "desc" },
];
const MEMBER_HISTORY = 60;

function summary(
  row: SummaryRow,
  today: string,
  person: (id: string) => PersonName,
): FitnessPlanSummary {
  const startsOn = fromDbDate(row.startsOn);
  const endsOn = row.endsOn ? fromDbDate(row.endsOn) : null;
  return {
    id: row.id,
    kind: row.kind as FitnessKind,
    name: row.name,
    goal: row.goal,
    days: row.days,
    startsOn,
    endsOn,
    state: planState({ status: row.status, startsOn, endsOn }, today),
    lineCount: row._count.items,
    member: row.member,
    createdBy: person(row.createdById),
    createdAt: row.createdAt.toISOString(),
    fromPackage: row.subscriptionId !== null,
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}

function memberSearch(q: string | undefined): Prisma.MemberWhereInput {
  if (!q) return {};
  // A phone the way people type it: spaces, dashes and the first zero do not count.
  const phone = q.replace(/[\s\-()+]/g, "").replace(/^0+/, "");
  return {
    OR: [
      { fullName: { contains: q, mode: "insensitive" } },
      ...(/^\d{1,9}$/.test(q) ? [{ memberNo: Number(q) }] : []),
      ...(/^\d{4,15}$/.test(phone) ? [{ phone: { contains: phone } }] : []),
    ],
  };
}

interface Reach {
  memberId: string;
  branchId: string;
  today: string;
  canManage: boolean;
}

@Injectable()
export class FitnessPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Lists ----------

  // Everybody's plans at the branch, or only the caller's own members when that is all their role gives.
  async list(
    actor: StaffContext,
    q: ListFitnessPlansDto,
    now = new Date(),
  ): Promise<FitnessPlanPageResponse> {
    const { today, timezone, member } = await this.branchMembers(
      actor,
      q.branchId,
      now,
    );
    const { page, pageSize, skip, take } = pageWindow(q);
    const view = q.view ?? "active";
    if (
      (q.from && !isDateString(q.from)) ||
      (q.to && !isDateString(q.to)) ||
      (q.from && q.to && q.to < q.from)
    )
      throw new BadRequestException("The dates must be calendar dates in order");
    const where: Prisma.MemberFitnessPlanWhereInput = {
      kind: q.kind,
      status: view === "ended" ? "ENDED" : "ACTIVE",
      ...(view === "ending"
        ? { endsOn: { lte: toDbDate(addDays(today, ENDING_SOON_DAYS)) } }
        : {}),
      member: { AND: [member, memberSearch(q.q)] },
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: localMidnightUtc(q.from, timezone) } : {}),
              ...(q.to
                ? { lt: localMidnightUtc(addDays(q.to, 1), timezone) }
                : {}),
            },
          }
        : {}),
    };
    if (q.kind === "WORKOUT" && q.video) {
      const withVideo = { exercise: { videoUrl: { not: null } } };
      where.items =
        q.video === "yes" ? { some: withVideo } : { none: withVideo };
    }
    if (
      q.kind === "MEAL" &&
      (q.minCalories !== undefined || q.maxCalories !== undefined)
    ) {
      const low = q.minCalories ?? 0;
      const high = q.maxCalories ?? Infinity;
      const all = await this.prisma.memberFitnessPlan.findMany({
        where,
        select: { id: true },
      });
      const calories = await dailyCaloriesOfPlans(
        this.prisma,
        all.map((p) => p.id),
      );
      where.id = {
        in: [...calories]
          .filter(([, daily]) => daily >= low && daily <= high)
          .map(([id]) => id),
      };
    }
    const [total, rows] = await Promise.all([
      this.prisma.memberFitnessPlan.count({ where }),
      this.prisma.memberFitnessPlan.findMany({
        where,
        select: SUMMARY,
        orderBy: view === "ending" ? [{ endsOn: "asc" }, ...ORDER] : ORDER,
        skip,
        take,
      }),
    ]);
    const [person, daily] = await Promise.all([
      personNames(
        this.prisma,
        rows.map((r) => r.createdById),
      ),
      q.kind === "MEAL"
        ? dailyCaloriesOfPlans(
            this.prisma,
            rows.map((r) => r.id),
          )
        : new Map<string, number>(),
    ]);
    return pageResult(
      rows.map((r) => ({
        ...summary(r, today, person),
        dailyCalories: daily.get(r.id) ?? null,
      })),
      total,
      page,
      pageSize,
    );
  }

  // Members with a running subscription and no running plan of this kind: who to write a plan for next.
  async without(
    actor: StaffContext,
    q: MembersWithoutPlanDto,
    now = new Date(),
  ): Promise<MembersWithoutPlanPageResponse> {
    const { today, member } = await this.branchMembers(actor, q.branchId, now);
    const { page, pageSize, skip, take } = pageWindow(q);
    const running = this.runningSubscription(today);
    const where: Prisma.MemberWhereInput = {
      AND: [
        member,
        memberSearch(q.q),
        this.subscribedMembers(today),
        this.noPlan(q.kind, today),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.member.count({ where }),
      this.prisma.member.findMany({
        where,
        select: {
          id: true,
          memberNo: true,
          fullName: true,
          subscriptions: {
            where: running,
            select: {
              endDate: true,
              trainerId: true,
              plan: { select: { name: true } },
            },
            orderBy: { endDate: "desc" },
          },
        },
        orderBy: { memberNo: "desc" },
        skip,
        take,
      }),
    ]);
    const chosen = rows.map((r) => ({
      row: r,
      sub:
        r.subscriptions.find((s) => s.trainerId !== null) ?? r.subscriptions[0],
    }));
    const person = await personNames(
      this.prisma,
      chosen.map((c) => c.sub?.trainerId ?? null),
    );
    return pageResult(
      chosen.flatMap(({ row, sub }) =>
        sub
          ? [
              {
                id: row.id,
                memberNo: row.memberNo,
                fullName: row.fullName,
                planName: sub.plan.name,
                endDate: fromDbDate(sub.endDate),
                trainerName: sub.trainerId ? person(sub.trainerId).name : null,
              },
            ]
          : [],
      ),
      total,
      page,
      pageSize,
    );
  }

  async forMember(
    actor: StaffContext,
    memberId: string,
    now = new Date(),
  ): Promise<MemberFitnessPlansResponse> {
    const reach = await this.reach(this.prisma, actor, memberId, now);
    const rows = await this.prisma.memberFitnessPlan.findMany({
      where: { memberId },
      select: SUMMARY,
      // ACTIVE sorts before ENDED.
      orderBy: [{ status: "asc" }, ...ORDER],
      take: MEMBER_HISTORY,
    });
    const person = await personNames(
      this.prisma,
      rows.map((r) => r.createdById),
    );
    return {
      memberId,
      canManage: reach.canManage,
      plans: rows.map((r) => summary(r, reach.today, person)),
    };
  }

  // ---------- One plan ----------

  async get(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<FitnessPlanResponse> {
    const plan = await this.prisma.memberFitnessPlan.findUnique({
      where: { id },
      select: { memberId: true },
    });
    if (!plan) throw new NotFoundException("Plan not found");
    const reach = await this.reach(this.prisma, actor, plan.memberId, now);
    return this.read(this.prisma, id, reach);
  }

  create(
    actor: StaffContext,
    dto: CreateFitnessPlanDto,
    now = new Date(),
  ): Promise<FitnessPlanResponse> {
    const { startsOn, endsOn } = this.dates(dto);
    return this.prisma.$transaction(async (tx) => {
      const reach = await this.manage(tx, actor, dto.memberId, now);
      await this.assertFilled(tx, dto);
      const template = dto.templateId
        ? await tx.fitnessTemplate.findUnique({
            where: { id: dto.templateId },
            include: { items: { select: { exerciseId: true, mealId: true } } },
          })
        : null;
      if (dto.templateId && (!template || template.kind !== dto.kind))
        throw new BadRequestException("Unknown template");
      if (template && !template.isActive)
        throw new BadRequestException("This template is turned off");
      const { rows, name } = await checkLines(
        tx,
        dto.kind,
        dto.days,
        dto.lines,
        template ? usedIds(template.items) : undefined,
      );
      const running = await tx.memberFitnessPlan.findFirst({
        where: { memberId: dto.memberId, kind: dto.kind, status: "ACTIVE" },
        select: { id: true },
      });
      if (running) {
        if (!dto.replace)
          throw new ConflictException(
            "The member already has a running plan of this kind",
          );
        await this.close(tx, actor, running.id, reach.branchId, now);
      }
      const plan = await tx.memberFitnessPlan.create({
        data: {
          memberId: dto.memberId,
          branchId: reach.branchId,
          kind: dto.kind,
          name: dto.name,
          goal: dto.goal ?? null,
          note: dto.note ?? null,
          days: dto.days,
          startsOn,
          endsOn,
          templateId: dto.templateId ?? null,
          createdById: actor.userId,
        },
        select: { id: true },
      });
      await tx.memberFitnessPlanItem.createMany({
        data: rows.map((r) => ({ planId: plan.id, name: name(r), ...r })),
      });
      await this.audit.record(
        {
          action: "FITNESS_PLAN_CREATED",
          entity: "member_fitness_plan",
          entityId: plan.id,
          branchId: reach.branchId,
          data: {
            memberId: dto.memberId,
            kind: dto.kind,
            name: dto.name,
            startsOn: dto.startsOn,
            endsOn: dto.endsOn ?? null,
            replacedPlanId: running?.id ?? null,
          },
        },
        tx,
      );
      return this.read(tx, plan.id, reach);
    });
  }

  update(
    actor: StaffContext,
    id: string,
    dto: UpdateFitnessPlanDto,
    now = new Date(),
  ): Promise<FitnessPlanResponse> {
    const { startsOn, endsOn } = this.dates(dto);
    return this.prisma.$transaction(async (tx) => {
      const { plan, reach } = await this.open(tx, actor, id, now);
      await this.assertFilled(tx, dto);
      const { rows, name } = await checkLines(
        tx,
        plan.kind as FitnessKind,
        dto.days,
        dto.lines,
        usedIds(plan.items),
      );
      await tx.memberFitnessPlan.update({
        where: { id },
        data: {
          name: dto.name,
          goal: dto.goal ?? null,
          note: dto.note ?? null,
          days: dto.days,
          startsOn,
          endsOn,
          updatedById: actor.userId,
        },
      });
      await tx.memberFitnessPlanItem.deleteMany({ where: { planId: id } });
      await tx.memberFitnessPlanItem.createMany({
        data: rows.map((r) => ({ planId: id, name: name(r), ...r })),
      });
      await this.audit.record(
        {
          action: "FITNESS_PLAN_UPDATED",
          entity: "member_fitness_plan",
          entityId: id,
          branchId: reach.branchId,
          data: {
            memberId: plan.memberId,
            kind: plan.kind,
            name: dto.name,
            startsOn: dto.startsOn,
            endsOn: dto.endsOn ?? null,
          },
        },
        tx,
      );
      return this.read(tx, id, reach);
    });
  }

  end(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<FitnessPlanResponse> {
    return this.prisma.$transaction(async (tx) => {
      const { reach } = await this.open(tx, actor, id, now);
      await this.close(tx, actor, id, reach.branchId, now);
      return this.read(tx, id, reach);
    });
  }

  // ---------- Member app ----------

  // A member's own running plans, for a member app. Refused while the owner keeps it off.
  async forMemberApp(
    memberId: string,
    now = new Date(),
  ): Promise<MemberAppFitnessPlan[]> {
    const settings = await this.prisma.subscriptionSettings.findUnique({
      where: { id: 1 },
      select: { memberAppFitnessPlans: true },
    });
    if (settings?.memberAppFitnessPlans === false)
      throw new ForbiddenException("Plans are not shown in the member app");
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { homeBranch: { select: { timezone: true } } },
    });
    if (!member) throw new NotFoundException("Member not found");
    const today = todayIn(member.homeBranch.timezone, now);
    const rows = await this.prisma.memberFitnessPlan.findMany({
      where: { memberId, status: "ACTIVE" },
      include: { items: LINES },
      orderBy: { kind: "desc" },
    });
    return rows.map((row) => {
      const startsOn = fromDbDate(row.startsOn);
      const endsOn = row.endsOn ? fromDbDate(row.endsOn) : null;
      return {
        id: row.id,
        kind: row.kind as FitnessKind,
        name: row.name,
        goal: row.goal,
        note: row.note,
        days: row.days,
        startsOn,
        endsOn,
        state: planState({ status: row.status, startsOn, endsOn }, today),
        lines: row.items.map((item) => lineView(item)),
        totals: totalsOf(row.items),
      };
    });
  }

  // ---------- Shared ----------

  private dates(dto: { startsOn: string; endsOn?: string | null }): {
    startsOn: Date;
    endsOn: Date | null;
  } {
    if (
      !isDateString(dto.startsOn) ||
      (dto.endsOn && !isDateString(dto.endsOn))
    )
      throw new BadRequestException("The date must be a calendar date");
    if (dto.endsOn && dto.endsOn < dto.startsOn)
      throw new BadRequestException("The plan ends before it starts");
    return {
      startsOn: toDbDate(dto.startsOn),
      endsOn: dto.endsOn ? toDbDate(dto.endsOn) : null,
    };
  }

  // What the club made required in Settings. A plan that a sale gives comes from its template and is not asked.
  private async assertFilled(tx: Tx, dto: UpdateFitnessPlanDto): Promise<void> {
    const { fields } = await loadScreenLayout(tx, "fitness");
    if (fields.goal === "REQUIRED" && !dto.goal)
      throw new BadRequestException("Write the plan's goal");
    if (fields.note === "REQUIRED" && !dto.note)
      throw new BadRequestException("Write a note for the member");
    if (fields.endsOn === "REQUIRED" && !dto.endsOn)
      throw new BadRequestException("Write the plan's last day");
  }

  private runningSubscription(today: string): Prisma.SubscriptionWhereInput {
    return {
      status: { in: ["ACTIVE", "FROZEN"] },
      endDate: { gte: toDbDate(today) },
    };
  }

  subscribedMembers(today: string): Prisma.MemberWhereInput {
    return {
      status: "ACTIVE",
      subscriptions: { some: this.runningSubscription(today) },
    };
  }

  // No plan of this kind, or only one whose days are over.
  noPlan(kind: FitnessKind, today: string): Prisma.MemberWhereInput {
    return {
      fitnessPlans: {
        none: {
          kind,
          status: "ACTIVE",
          OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(today) } }],
        },
      },
    };
  }

  // The members whose plans the caller may see at a branch.
  async branchMembers(
    actor: StaffContext,
    branchId: string,
    now: Date,
  ): Promise<{
    today: string;
    timezone: string;
    member: Prisma.MemberWhereInput;
  }> {
    assertBranch(actor, branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { timezone: true },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    const { timezone } = branch;
    const today = todayIn(timezone, now);
    if (
      hasPermission(actor, "fitness.plan.read", branchId) ||
      hasPermission(actor, "fitness.plan.manage", branchId)
    )
      return { today, timezone, member: { homeBranchId: branchId } };
    if (hasPermission(actor, "fitness.plan.own", branchId))
      return {
        today,
        timezone,
        member: {
          homeBranchId: branchId,
          subscriptions: { some: this.trainedBy(actor, today) },
        },
      };
    throw new ForbiddenException(
      "Reading workout and meal plans is not in your role",
    );
  }

  private trainedBy(
    actor: StaffContext,
    today: string,
  ): Prisma.SubscriptionWhereInput {
    return { trainerId: actor.userId, ...this.runningSubscription(today) };
  }

  // What the caller may do with one member's plans. Out of reach looks the same as not found.
  private async reach(
    db: Tx | PrismaService,
    actor: StaffContext,
    memberId: string,
    now: Date,
  ): Promise<Reach> {
    const member = await db.member.findUnique({
      where: { id: memberId },
      select: {
        id: true,
        homeBranchId: true,
        homeBranch: { select: { timezone: true } },
      },
    });
    if (!member || !canAccessBranch(actor, member.homeBranchId))
      throw new NotFoundException("Member not found");
    const branchId = member.homeBranchId;
    const today = todayIn(member.homeBranch.timezone, now);
    const reach = { memberId, branchId, today };
    if (hasPermission(actor, "fitness.plan.manage", branchId))
      return { ...reach, canManage: true };
    if (hasPermission(actor, "fitness.plan.own", branchId)) {
      const own = await db.subscription.findFirst({
        where: { memberId, ...this.trainedBy(actor, today) },
        select: { id: true },
      });
      if (own) return { ...reach, canManage: true };
    }
    if (hasPermission(actor, "fitness.plan.read", branchId))
      return { ...reach, canManage: false };
    throw new ForbiddenException("This member's plans are not yours to see");
  }

  // Locks the member, so two people giving a plan at once cannot both win.
  private async manage(
    tx: Tx,
    actor: StaffContext,
    memberId: string,
    now: Date,
  ): Promise<Reach> {
    await tx.$queryRaw`SELECT id FROM members WHERE id = ${memberId}::uuid FOR UPDATE`;
    const reach = await this.reach(tx, actor, memberId, now);
    if (!reach.canManage)
      throw new ForbiddenException(
        "Writing this member's plans is not in your role",
      );
    return reach;
  }

  private async open(tx: Tx, actor: StaffContext, id: string, now: Date) {
    const found = await tx.memberFitnessPlan.findUnique({
      where: { id },
      select: { memberId: true },
    });
    if (!found) throw new NotFoundException("Plan not found");
    const reach = await this.manage(tx, actor, found.memberId, now);
    // Read again under the member's lock.
    const plan = await tx.memberFitnessPlan.findUniqueOrThrow({
      where: { id },
      include: { items: { select: { exerciseId: true, mealId: true } } },
    });
    if (plan.status !== "ACTIVE")
      throw new ConflictException("This plan has ended");
    return { plan, reach };
  }

  private async close(
    tx: Tx,
    actor: StaffContext,
    id: string,
    branchId: string,
    now: Date,
  ): Promise<void> {
    const row = await tx.memberFitnessPlan.update({
      where: { id },
      data: { status: "ENDED", endedById: actor.userId, endedAt: now },
      select: { memberId: true, kind: true, name: true },
    });
    await this.audit.record(
      {
        action: "FITNESS_PLAN_ENDED",
        entity: "member_fitness_plan",
        entityId: id,
        branchId,
        data: row,
      },
      tx,
    );
  }

  private async read(
    db: Tx | PrismaService,
    id: string,
    reach: Reach,
  ): Promise<FitnessPlanResponse> {
    const row = await db.memberFitnessPlan.findUnique({
      where: { id },
      select: { ...SUMMARY, note: true, endedById: true, items: LINES },
    });
    if (!row) throw new NotFoundException("Plan not found");
    const person = await personNames(db, [row.createdById, row.endedById]);
    return {
      ...summary(row, reach.today, person),
      note: row.note,
      endedBy: row.endedById ? person(row.endedById) : null,
      canManage: reach.canManage && row.status === "ACTIVE",
      lines: row.items.map((item) => lineView(item)),
      totals: totalsOf(row.items),
    };
  }
}
