import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { fromDbDate, toDbDate, todayIn } from "../common/dates";
import { fmt, sameMoney, toMoney, ZERO } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import { branchSales, type MonthSale } from "../reports/seller-sales";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";
import { sellersAt } from "./sellers";
import { BONUS_SLIP, bonusStateOf } from "./target-bonus";
import type {
  CopyTargetsDto,
  SetTargetsDto,
  TargetHistoryQueryDto,
  TargetsQueryDto,
} from "./targets.dto";
import type {
  CopyTargetsResponse,
  TargetHistoryResponse,
  TargetRow,
  TargetsResponse,
} from "./targets.response";
import {
  daysLeftIn,
  MONTHS_AHEAD,
  monthSpan,
  progressOf,
  shiftMonth,
  soldOf,
  type TargetCounts,
} from "./targets.rules";

// TARGETS-01: a monthly sales target for a branch and for each of its sellers. Nothing here writes to the ledger or to a
// payslip: a target is a number to compare with, and what was sold is counted from the invoices with the same query as the
// sellers report. SALES-TEAM-01 adds an optional bonus for a seller's target, which sales-bonus-payroll.ts pays when
// payroll asks.
//
// Who may: target.own reads one's own target. target.read reads the branch's and everybody's. target.manage writes them.
// Whoever holds target.own and report.view also sees the branch's own target, since the reports show them its sales
// already; the screen's settings can open it to every seller. A bonus is pay: target.manage and the seller see it, and
// nobody writes their own.

type Db = Prisma.TransactionClient | PrismaService;
type Branch = { id: string; name: string; timezone: string; currency: string };
type Saved = Prisma.SalesTargetGetPayload<{
  include: typeof WITH_SELLER;
}>;
const WITH_SELLER = {
  seller: { select: { id: true, fullName: true, phone: true } },
  paid: { select: { slip: BONUS_SLIP } },
} satisfies Prisma.SalesTargetInclude;

const monthDate = (month: string) => toDbDate(`${month}-01`);
const monthOf = (date: Date) => fromDbDate(date).slice(0, 7);

@Injectable()
export class TargetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Reading ----------

  async month(
    actor: StaffContext,
    q: TargetsQueryDto,
    now = new Date(),
  ): Promise<TargetsResponse> {
    const branch = await this.branch(actor, q.branchId);
    const today = todayIn(branch.timezone, now);
    const month = q.month ?? today.slice(0, 7);
    const sees = await this.sees(actor, branch.id);
    const before = shiftMonth(month, -1);
    // Without the branch's figures, not even its sales are read.
    const onlyMine = sees.branch ? undefined : actor.userId;
    const [saved, sales, people] = await Promise.all([
      this.prisma.salesTarget.findMany({
        where: {
          branchId: branch.id,
          month: { in: [monthDate(before), monthDate(month)] },
        },
        include: WITH_SELLER,
      }),
      branchSales(
        this.prisma,
        branch.id,
        monthSpan(before).from,
        monthSpan(month).to,
        onlyMine,
      ),
      this.sellersAt(this.prisma, branch.id),
    ]);
    const current = saved.filter((one) => monthOf(one.month) === month);
    const last = saved.filter((one) => monthOf(one.month) === before);
    const withFile = await this.withEmployeeFile(current);
    const row = (id: string | null, name: string | null): TargetRow =>
      this.row(branch, { id, name }, month, today, {
        target: current.find((one) => one.sellerId === id) ?? null,
        previous: last.find((one) => one.sellerId === id) ?? null,
        sales,
        sells: id === null || people.has(id),
        hasFile: id !== null && withFile.has(id),
        showsBonus: sees.manage || id === actor.userId,
      });

    // Everybody who can sell here, and whoever has a target or a sale in the month.
    const names = new Map(people);
    for (const one of current)
      if (one.seller && !names.has(one.seller.id))
        names.set(one.seller.id, one.seller.fullName ?? one.seller.phone);
    for (const sale of sales)
      if (sale.month === month && sale.sellerId && !names.has(sale.sellerId))
        names.set(sale.sellerId, sale.sellerName);

    const sellers = sees.sellers
      ? [...names].map(([id, name]) => row(id, name)).sort(byProgress)
      : [];
    const open = month >= today.slice(0, 7);
    const manage = sees.manage && open && inReach(month, today);
    return {
      branchId: branch.id,
      branchName: branch.name,
      currency: branch.currency,
      month,
      today,
      daysInMonth: monthSpan(month).days,
      daysLeft: daysLeftIn(month, today),
      branch: sees.branch ? row(null, branch.name) : null,
      mine: names.has(actor.userId)
        ? row(actor.userId, names.get(actor.userId) ?? null)
        : null,
      sellers,
      sellersTarget: sees.sellers
        ? fmt(
            current
              .filter(
                (one) =>
                  one.sellerId !== null && one.currency === branch.currency,
              )
              .reduce((sum, one) => sum.plus(one.amount), ZERO),
          )
        : null,
      can: {
        manage,
        copy:
          manage &&
          last.some(
            (one) =>
              !current.some((written) => written.sellerId === one.sellerId),
          ),
        seeSellers: sees.sellers,
        seeBonuses: sees.manage,
      },
    };
  }

  /** Target and sales month by month, for the branch or for one seller. */
  async history(
    actor: StaffContext,
    q: TargetHistoryQueryDto,
    now = new Date(),
  ): Promise<TargetHistoryResponse> {
    const branch = await this.branch(actor, q.branchId);
    const sees = await this.sees(actor, branch.id);
    const allowed = q.sellerId
      ? sees.sellers || q.sellerId === actor.userId
      : sees.branch;
    if (!allowed)
      throw new ForbiddenException("You can see your own target only");
    const today = todayIn(branch.timezone, now);
    const thisMonth = today.slice(0, 7);
    const count = q.months ?? 6;
    const months = Array.from({ length: count }, (_, index) =>
      shiftMonth(thisMonth, index - count + 1),
    );
    const first = months[0] ?? thisMonth;
    const [saved, sales] = await Promise.all([
      this.prisma.salesTarget.findMany({
        where: {
          branchId: branch.id,
          sellerId: q.sellerId ?? null,
          month: { gte: monthDate(first), lte: monthDate(thisMonth) },
        },
      }),
      branchSales(
        this.prisma,
        branch.id,
        monthSpan(first).from,
        monthSpan(thisMonth).to,
        q.sellerId,
      ),
    ]);
    return {
      branchId: branch.id,
      sellerId: q.sellerId ?? null,
      months: months.map((month) => {
        const target = saved.find((one) => monthOf(one.month) === month);
        const counts = (target?.counts ?? "ALL") as TargetCounts;
        const currency = target?.currency ?? branch.currency;
        const { counted } = soldOf(
          sales,
          month,
          currency,
          counts,
          q.sellerId,
        );
        const progress = target
          ? progressOf(target.amount, counted, month, today)
          : null;
        return {
          month,
          currency,
          target: target ? fmt(target.amount) : null,
          counts,
          sold: fmt(counted),
          percent: progress?.percent ?? null,
          status: progress?.status ?? null,
        };
      }),
    };
  }

  // ---------- Writing ----------

  async set(
    actor: StaffContext,
    dto: SetTargetsDto,
    now = new Date(),
  ): Promise<TargetsResponse> {
    const branch = await this.branch(actor, dto.branchId);
    this.assertOpen(branch, dto.month, now);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branch.id, dto.month);
      const [{ fields }, people, saved] = await Promise.all([
        loadScreenLayout(tx, "targets"),
        this.sellersAt(tx, branch.id),
        tx.salesTarget.findMany({
          where: { branchId: branch.id, month: monthDate(dto.month) },
        }),
      ]);
      for (const entry of dto.targets) {
        const old = saved.find((one) => one.sellerId === entry.sellerId);
        const own = entry.sellerId === actor.userId;
        if (entry.amount === null) {
          if (!old) continue;
          if (own && old.bonus) throw new ForbiddenException(OWN_BONUS);
          await tx.salesTarget.delete({ where: { id: old.id } });
          await this.audit.record(
            {
              action: "SALES_TARGET_REMOVED",
              entity: "sales_target",
              entityId: old.id,
              actorUserId: actor.userId,
              branchId: branch.id,
              data: {
                month: dto.month,
                sellerId: entry.sellerId,
                amount: fmt(old.amount),
                currency: old.currency,
                counts: old.counts,
                bonus: old.bonus ? fmt(old.bonus) : null,
              },
            },
            tx,
          );
          continue;
        }
        const amount = toMoney(entry.amount);
        if (!amount.greaterThan(ZERO))
          throw new BadRequestException("A target is more than zero");
        if (entry.sellerId !== null && !old && !people.has(entry.sellerId))
          throw new BadRequestException(
            "A target can only be given to somebody who sells at this branch",
          );
        // A field that is hidden in the settings keeps what was there.
        const counts =
          fields.counts === "HIDDEN"
            ? (old?.counts ?? "ALL")
            : (entry.counts ?? old?.counts ?? "ALL");
        const note =
          fields.note === "HIDDEN" || entry.note === undefined
            ? (old?.note ?? null)
            : entry.note;
        const sent =
          typeof entry.bonus === "string" ? toMoney(entry.bonus) : entry.bonus;
        if (sent && !sent.greaterThan(ZERO))
          throw new BadRequestException("A bonus is more than zero");
        if (sent && entry.sellerId === null)
          throw new BadRequestException("A branch's own target has no bonus");
        const bonus =
          fields.bonus === "HIDDEN" || sent === undefined
            ? (old?.bonus ?? null)
            : sent;
        if (
          old &&
          old.amount.equals(amount) &&
          old.counts === counts &&
          sameMoney(old.bonus, bonus) &&
          old.note === note &&
          old.currency === branch.currency
        )
          continue;
        if (own && (bonus || old?.bonus))
          throw new ForbiddenException(OWN_BONUS);
        const values = {
          amount,
          counts,
          bonus,
          note,
          currency: branch.currency,
          updatedById: actor.userId,
        };
        const row = old
          ? await tx.salesTarget.update({
              where: { id: old.id },
              data: values,
            })
          : await tx.salesTarget.create({
              data: {
                ...values,
                branchId: branch.id,
                sellerId: entry.sellerId,
                month: monthDate(dto.month),
                createdById: actor.userId,
              },
            });
        await this.audit.record(
          {
            action: "SALES_TARGET_SET",
            entity: "sales_target",
            entityId: row.id,
            actorUserId: actor.userId,
            branchId: branch.id,
            data: {
              month: dto.month,
              sellerId: entry.sellerId,
              amount: fmt(amount),
              currency: branch.currency,
              counts,
              bonus: bonus ? fmt(bonus) : null,
              previousAmount: old ? fmt(old.amount) : null,
              previousCounts: old?.counts ?? null,
              previousBonus: old?.bonus ? fmt(old.bonus) : null,
            },
          },
          tx,
        );
      }
    });
    return this.month(
      actor,
      { branchId: branch.id, month: dto.month },
      now,
    );
  }

  /** Last month's targets, bonuses included, for whoever has none yet. What is written already stays. */
  async copy(
    actor: StaffContext,
    dto: CopyTargetsDto,
    now = new Date(),
  ): Promise<CopyTargetsResponse> {
    const branch = await this.branch(actor, dto.branchId);
    this.assertOpen(branch, dto.month, now);
    const from = shiftMonth(dto.month, -1);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branch.id, dto.month);
      const [people, last, current] = await Promise.all([
        this.sellersAt(tx, branch.id),
        tx.salesTarget.findMany({
          where: { branchId: branch.id, month: monthDate(from) },
        }),
        tx.salesTarget.findMany({
          where: { branchId: branch.id, month: monthDate(dto.month) },
          select: { sellerId: true },
        }),
      ]);
      if (last.length === 0)
        throw new BadRequestException("The month before has no targets");
      const fresh = last.filter(
        (one) =>
          !current.some((written) => written.sellerId === one.sellerId) &&
          one.currency === branch.currency &&
          (one.sellerId === null || people.has(one.sellerId)),
      );
      if (fresh.length > 0) {
        await tx.salesTarget.createMany({
          data: fresh.map((one) => ({
            branchId: branch.id,
            sellerId: one.sellerId,
            month: monthDate(dto.month),
            amount: one.amount,
            currency: one.currency,
            counts: one.counts,
            // Nobody writes their own bonus, not by copying either.
            bonus: one.sellerId === actor.userId ? null : one.bonus,
            note: one.note,
            createdById: actor.userId,
            updatedById: actor.userId,
          })),
        });
        await this.audit.record(
          {
            action: "SALES_TARGETS_COPIED",
            entity: "sales_target",
            entityId: null,
            actorUserId: actor.userId,
            branchId: branch.id,
            data: { from, month: dto.month, copied: fresh.length },
          },
          tx,
        );
      }
      return { copied: fresh.length, skipped: last.length - fresh.length };
    });
  }

  // ---------- Shared ----------

  private async branch(
    actor: StaffContext,
    branchId: string,
  ): Promise<Branch> {
    assertBranch(actor, branchId);
    if (
      !(["target.own", "target.read", "target.manage"] as const).some((code) =>
        hasPermission(actor, code, branchId),
      )
    )
      throw new ForbiddenException("You cannot open the sales targets");
    return this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { id: true, name: true, timezone: true, currency: true },
    });
  }

  private async sees(
    actor: StaffContext,
    branchId: string,
  ): Promise<{ sellers: boolean; branch: boolean; manage: boolean }> {
    const manage = hasPermission(actor, "target.manage", branchId);
    const sellers = manage || hasPermission(actor, "target.read", branchId);
    if (sellers || hasPermission(actor, "report.view", branchId))
      return { sellers, branch: true, manage };
    const { columns } = await loadScreenLayout(this.prisma, "targets");
    return { sellers, branch: columns.branchForSellers === "SHOWN", manage };
  }

  private assertOpen(branch: Branch, month: string, now: Date): void {
    const today = todayIn(branch.timezone, now);
    if (month < today.slice(0, 7))
      throw new BadRequestException("The month is over, so its targets stay");
    if (!inReach(month, today))
      throw new BadRequestException(
        `Targets can be written at most ${MONTHS_AHEAD} months ahead`,
      );
  }

  /** Two people writing the same month wait for each other, so nobody gets two targets. */
  private async lock(
    tx: Prisma.TransactionClient,
    branchId: string,
    month: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`sales-targets:${branchId}:${month}`}, 0))) AS "targets_lock"`;
  }

  private async sellersAt(
    db: Db,
    branchId: string,
  ): Promise<Map<string, string | null>> {
    return new Map(
      (await sellersAt(db, branchId)).map(({ id, name }) => [id, name]),
    );
  }

  /** The sellers with a bonus who have an employee file, without which payroll cannot pay them. */
  private async withEmployeeFile(
    targets: readonly Saved[],
  ): Promise<Set<string>> {
    const ids = targets.flatMap((one) =>
      one.bonus && one.sellerId ? [one.sellerId] : [],
    );
    if (ids.length === 0) return new Set();
    const rows = await this.prisma.employeeProfile.findMany({
      where: { userId: { in: ids } },
      select: { userId: true },
    });
    return new Set(rows.flatMap((row) => (row.userId ? [row.userId] : [])));
  }

  private row(
    branch: Branch,
    who: { id: string | null; name: string | null },
    month: string,
    today: string,
    found: {
      target: Saved | null;
      previous: Saved | null;
      sales: readonly MonthSale[];
      sells: boolean;
      hasFile: boolean;
      showsBonus: boolean;
    },
  ): TargetRow {
    const { target, previous, sales, sells } = found;
    const counts = (target?.counts ?? "ALL") as TargetCounts;
    const currency = target?.currency ?? branch.currency;
    const seller = who.id ?? undefined;
    const sold = soldOf(sales, month, currency, counts, seller);
    const progress = target
      ? progressOf(target.amount, sold.counted, month, today)
      : null;
    const bonus = found.showsBonus && target?.bonus ? target.bonus : null;
    const state =
      target && bonus
        ? bonusStateOf(
            target.paid?.slip,
            month < today.slice(0, 7),
            progress?.status === "REACHED",
          )
        : null;
    const part = (one: { amount: Prisma.Decimal; count: number }) => ({
      amount: fmt(one.amount),
      count: one.count,
    });
    return {
      seller: who.id === null ? null : { id: who.id, name: who.name },
      sells,
      target: target
        ? {
            id: target.id,
            amount: fmt(target.amount),
            counts,
            bonus: bonus ? fmt(bonus) : null,
            note: target.note,
            updatedAt: target.updatedAt.toISOString(),
          }
        : null,
      currency,
      sold: {
        total: fmt(sold.total),
        counted: fmt(sold.counted),
        subscriptions: part(sold.parts.subscriptions),
        shop: part(sold.parts.shop),
        services: part(sold.parts.services),
        others: sold.others.map((one) => ({
          currency: one.currency,
          amount: fmt(one.amount),
        })),
      },
      progress: progress
        ? {
            status: progress.status,
            percent: progress.percent,
            remaining: fmt(progress.remaining),
            expected: fmt(progress.expected),
            perDay: progress.perDay ? fmt(progress.perDay) : null,
          }
        : null,
      bonus: state
        ? { state, noEmployeeFile: state === "WAITING" && !found.hasFile }
        : null,
      previous: {
        target: previous ? fmt(previous.amount) : null,
        // Counted as this month's target counts, in the same currency, so the two can be compared.
        sold: fmt(
          soldOf(sales, shiftMonth(month, -1), currency, counts, seller)
            .counted,
        ),
      },
    };
  }
}

const OWN_BONUS = "Nobody writes a target with a bonus for themselves";

const inReach = (month: string, today: string): boolean =>
  month <= shiftMonth(today.slice(0, 7), MONTHS_AHEAD);

/** Whoever has a target first, the nearest to it at the top; then the rest by what they sold. */
function byProgress(a: TargetRow, b: TargetRow): number {
  if ((a.progress === null) !== (b.progress === null))
    return a.progress === null ? 1 : -1;
  return (
    (b.progress?.percent ?? 0) - (a.progress?.percent ?? 0) ||
    Number(b.sold.counted) - Number(a.sold.counted) ||
    (a.seller?.name ?? "").localeCompare(b.seller?.name ?? "", "ar")
  );
}
