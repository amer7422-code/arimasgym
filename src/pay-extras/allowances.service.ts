import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  hasPermission,
  type StaffContext,
} from "../auth/staff-scope";
import { monthDate } from "../commissions/commission-events";
import { fromDbDate } from "../common/dates";
import { fmt, toMoney, ZERO } from "../common/money";
import { PayrollService } from "../hr/payroll.service";
import { PrismaService } from "../prisma/prisma.service";
import { MONTHS_AHEAD, shiftMonth } from "../targets/targets.rules";
import { payExtraRules } from "./overtime-days";
import {
  branchFacts,
  monthAt,
  namer,
  type Db,
  type Tx,
} from "./pay-extras.common";
import type { RecordAllowanceDto } from "./pay-extras.dto";
import type {
  AllowancePersonResponse,
  AllowanceResponse,
  AllowancesResponse,
} from "./pay-extras.response";
import { allowanceState, type AllowanceStatus } from "./pay-extras.rules";

// PAY-EXTRAS-01 (owner's rule, 2027-01-01): a fixed amount with a name, every month beside the salary.
//   * Writing one: a holder of allowance.record, never for themselves, from this month on.
//   * Approving: somebody else who holds allowance.approve, as for a contract's salary.
//   * Paying: payroll puts each one on the payslip as its own line (pay-extras-payroll.ts); part of a month pays its days.
//   * An approved amount never changes: it is stopped after a month, and another is written.

const INCLUDE = {
  branch: { select: { timezone: true } },
  employeeProfile: { select: { id: true, fullName: true, userId: true } },
} satisfies Prisma.EmployeeAllowanceInclude;
type Row = Prisma.EmployeeAllowanceGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class AllowancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly payroll: PayrollService,
  ) {}

  async list(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<AllowancesResponse> {
    assertBranch(actor, branchId);
    if (
      !hasPermission(actor, "allowance.record", branchId) &&
      !hasPermission(actor, "allowance.approve", branchId)
    )
      throw new ForbiddenException(
        "Reading the allowances needs allowance.record or allowance.approve",
      );
    const branch = await branchFacts(this.prisma, branchId);
    const [rules, rows] = await Promise.all([
      payExtraRules(this.prisma, branch.id),
      this.prisma.employeeAllowance.findMany({
        where: { branchId: branch.id },
        include: INCLUDE,
        orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
      }),
    ]);
    const items = await this.views(this.prisma, actor, rows, now);
    const active = rows.filter(
      (row, index) =>
        items[index].state === "ACTIVE" && row.currency === branch.currency,
    );
    return {
      month: monthAt(branch, now),
      currency: branch.currency,
      enabled: rules.allowancesEnabled,
      items,
      waiting: items.filter((item) => item.state === "WAITING").length,
      monthTotal: fmt(
        active.reduce((total, row) => total.plus(row.amount), ZERO),
      ),
    };
  }

  // Everybody the branch pays this month. Without an amount: what they earn is for a reader of payroll.
  async people(
    actor: StaffContext,
    branchId: string,
    now = new Date(),
  ): Promise<AllowancePersonResponse[]> {
    assertBranch(actor, branchId);
    const branch = await branchFacts(this.prisma, branchId);
    return (
      await this.payroll.payees(this.prisma, branch, monthAt(branch, now))
    )
      .filter((payee) => payee.userId !== actor.userId)
      .map((payee) => ({
        employeeProfileId: payee.employeeProfileId,
        name: payee.fullName,
      }));
  }

  async record(
    actor: StaffContext,
    dto: RecordAllowanceDto,
    now = new Date(),
  ): Promise<AllowanceResponse> {
    assertBranch(actor, dto.branchId);
    const amount = toMoney(dto.amount);
    if (amount.isZero())
      throw new BadRequestException("amount must be greater than zero");
    return this.prisma.$transaction(async (tx) => {
      const branch = await branchFacts(tx, dto.branchId);
      if (!branch.isActive)
        throw new BadRequestException("Unknown or inactive branch");
      if (!(await payExtraRules(tx, branch.id)).allowancesEnabled)
        throw new ConflictException(
          "Fixed allowances are switched off for this branch (allowances and overtime settings)",
        );
      const month = monthAt(branch, now);
      if (
        dto.startsMonth < month ||
        dto.startsMonth > shiftMonth(month, MONTHS_AHEAD)
      )
        throw new BadRequestException(
          `An allowance starts this month or up to ${MONTHS_AHEAD} months ahead; add an earlier one to the payslip by hand`,
        );
      if (dto.endsMonth && dto.endsMonth < dto.startsMonth)
        throw new BadRequestException(
          "The last month comes after the first month, or is the same",
        );
      const payee = (await this.payroll.payees(tx, branch, month)).find(
        (one) => one.employeeProfileId === dto.employeeProfileId,
      );
      if (!payee)
        throw new BadRequestException(
          "An allowance needs an approved monthly salary in the currency of the branch",
        );
      if (payee.userId === actor.userId)
        throw new ForbiddenException("Nobody writes their own allowance");
      const id = randomUUID();
      await tx.employeeAllowance.create({
        data: {
          id,
          branchId: branch.id,
          employeeProfileId: dto.employeeProfileId,
          name: dto.name,
          amount,
          currency: branch.currency,
          startsMonth: monthDate(dto.startsMonth),
          endsMonth: dto.endsMonth ? monthDate(dto.endsMonth) : null,
          requestedById: actor.userId,
          requestedAt: now,
        },
      });
      const row = await this.load(tx, id);
      await this.log(tx, "ALLOWANCE_REQUESTED", row);
      return this.view(tx, actor, row, now);
    });
  }

  async approve(
    actor: StaffContext,
    id: string,
    note?: string,
    now = new Date(),
  ): Promise<AllowanceResponse> {
    return this.change(actor, id, "allowance.approve", now, (row) => {
      this.assertPending(row);
      if (row.requestedById === actor.userId)
        throw new ForbiddenException(
          "Somebody else approves an allowance you wrote",
        );
      return {
        action: "ALLOWANCE_APPROVED",
        data: {
          status: "APPROVED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note || null,
        },
      };
    });
  }

  async reject(
    actor: StaffContext,
    id: string,
    note: string,
    now = new Date(),
  ): Promise<AllowanceResponse> {
    return this.change(actor, id, "allowance.approve", now, (row) => {
      this.assertPending(row);
      return {
        action: "ALLOWANCE_REJECTED",
        data: {
          status: "REJECTED",
          decidedById: actor.userId,
          decidedAt: now,
          decisionNote: note,
        },
      };
    });
  }

  async withdraw(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<AllowanceResponse> {
    return this.change(actor, id, "allowance.record", now, (row) => {
      this.assertPending(row);
      if (row.requestedById !== actor.userId)
        throw new ForbiddenException(
          "Only whoever wrote an allowance withdraws it",
        );
      return {
        action: "ALLOWANCE_WITHDRAWN",
        data: {
          status: "CANCELLED",
          decidedById: actor.userId,
          decidedAt: now,
        },
      };
    });
  }

  // The last month it is paid: the one before this at the earliest. One that did not start yet is never paid.
  async stop(
    actor: StaffContext,
    id: string,
    lastMonth: string,
    now = new Date(),
  ): Promise<AllowanceResponse> {
    return this.change(actor, id, "allowance.approve", now, (row) => {
      const month = monthAt(row.branch, now);
      const ends = row.endsMonth && fromDbDate(row.endsMonth).slice(0, 7);
      if (row.status !== "APPROVED" || (ends !== null && ends < month))
        throw new ConflictException("This allowance is not being paid");
      if (lastMonth < shiftMonth(month, -1))
        throw new BadRequestException(
          "An allowance stops with last month at the earliest",
        );
      if (ends !== null && lastMonth > ends)
        throw new BadRequestException("It already stops earlier than that");
      const stopped = { stoppedById: actor.userId, stoppedAt: now };
      return {
        action: "ALLOWANCE_STOPPED",
        data:
          lastMonth < fromDbDate(row.startsMonth).slice(0, 7)
            ? { ...stopped, status: "CANCELLED" }
            : { ...stopped, endsMonth: monthDate(lastMonth) },
      };
    });
  }

  // ---------- Parts ----------

  private async change(
    actor: StaffContext,
    id: string,
    permission: "allowance.record" | "allowance.approve",
    now: Date,
    step: (row: Row) => {
      action: string;
      data: Prisma.EmployeeAllowanceUncheckedUpdateInput;
    },
  ): Promise<AllowanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "employee_allowances" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.employeeAllowance.findUnique({
        where: { id },
        include: INCLUDE,
      });
      if (
        !row ||
        !canAccessBranch(actor, row.branchId) ||
        !hasPermission(actor, permission, row.branchId)
      )
        throw new NotFoundException("Allowance not found");
      if (row.employeeProfile.userId === actor.userId)
        throw new ForbiddenException("Nobody decides their own allowance");
      const { action, data } = step(row);
      await tx.employeeAllowance.update({ where: { id }, data });
      const after = await this.load(tx, id);
      await this.log(tx, action, after);
      return this.view(tx, actor, after, now);
    });
  }

  private assertPending(row: Row): void {
    if (row.status !== "PENDING")
      throw new ConflictException("This allowance was already decided");
  }

  private load(db: Db, id: string): Promise<Row> {
    return db.employeeAllowance.findUniqueOrThrow({
      where: { id },
      include: INCLUDE,
    });
  }

  private async log(tx: Tx, action: string, row: Row): Promise<void> {
    await this.audit.record(
      {
        action,
        entity: "employee_allowance",
        entityId: row.id,
        branchId: row.branchId,
        data: {
          employeeProfileId: row.employeeProfileId,
          amount: fmt(row.amount),
          currency: row.currency,
          startsMonth: fromDbDate(row.startsMonth).slice(0, 7),
          endsMonth: row.endsMonth && fromDbDate(row.endsMonth).slice(0, 7),
          status: row.status,
        },
      },
      tx,
    );
  }

  private async view(
    db: Db,
    actor: StaffContext,
    row: Row,
    now: Date,
  ): Promise<AllowanceResponse> {
    return (await this.views(db, actor, [row], now))[0];
  }

  private async views(
    db: Db,
    actor: StaffContext,
    rows: readonly Row[],
    now: Date,
  ): Promise<AllowanceResponse[]> {
    const person = await namer(
      db,
      rows.flatMap((row) => [
        row.requestedById,
        row.decidedById,
        row.stoppedById,
      ]),
    );
    return rows.map((row): AllowanceResponse => {
      const months = {
        startsMonth: fromDbDate(row.startsMonth).slice(0, 7),
        endsMonth: row.endsMonth && fromDbDate(row.endsMonth).slice(0, 7),
      };
      const state = allowanceState(
        { status: row.status, ...months },
        monthAt(row.branch, now),
      );
      const others = row.employeeProfile.userId !== actor.userId;
      const waiting = state === "WAITING";
      const wrote = row.requestedById === actor.userId;
      const approves =
        others && hasPermission(actor, "allowance.approve", row.branchId);
      return {
        id: row.id,
        branchId: row.branchId,
        employee: {
          id: row.employeeProfile.id,
          name: row.employeeProfile.fullName,
        },
        name: row.name,
        amount: fmt(row.amount),
        currency: row.currency,
        ...months,
        status: row.status as AllowanceStatus,
        state,
        requestedBy: person(row.requestedById),
        requestedAt: row.requestedAt.toISOString(),
        decidedBy: row.decidedById ? person(row.decidedById) : null,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        decisionNote: row.decisionNote,
        stoppedBy: row.stoppedById ? person(row.stoppedById) : null,
        stoppedAt: row.stoppedAt?.toISOString() ?? null,
        actions: {
          approve: waiting && approves && !wrote,
          reject: waiting && approves,
          withdraw:
            waiting &&
            others &&
            wrote &&
            hasPermission(actor, "allowance.record", row.branchId),
          stop: approves && (state === "ACTIVE" || state === "UPCOMING"),
        },
      };
    });
  }
}
