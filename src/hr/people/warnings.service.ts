import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../../audit/audit.service";
import {
  assertBranch,
  branchFilter,
  hasPermission,
  type StaffContext,
} from "../../auth/staff-scope";
import { fromDbDate, toDbDate } from "../../common/dates";
import { pageWindow } from "../../common/pagination";
import { PrismaService } from "../../prisma/prisma.service";
import { loadScreenLayout } from "../../screen-layouts/screen-layouts";
import type { PlanEmployee } from "../shifts.service";
import {
  assertWorksAt,
  branchStaff,
  branchToday,
  dayOrNull,
  ownProfileId,
  staffNames,
  type Tx,
} from "./people.common";
import type {
  AcknowledgeWarningDto,
  IssueWarningDto,
  ListWarningsDto,
  WithdrawWarningDto,
} from "./people.dto";
import type { PersonName, WarningResponse } from "./people.response";
import { warningCounts, type WarningLevel } from "./people.rules";

// HR-PEOPLE-09: warnings. One is never deleted or rewritten: a mistake is withdrawn with a reason and stays in the file.
// The employee reads it in the app, confirms they saw it and may answer. A warning changes no pay; a deduction stays a
// payroll line of its own.

const WARNING_INCLUDE = {
  employeeProfile: { select: { fullName: true, userId: true } },
  branch: { select: { name: true, timezone: true } },
} satisfies Prisma.EmployeeWarningInclude;
type WarningRecord = Prisma.EmployeeWarningGetPayload<{
  include: typeof WARNING_INCLUDE;
}>;

@Injectable()
export class WarningsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: StaffContext, dto: ListWarningsDto, now = new Date()) {
    assertBranch(actor, dto.branchId);
    const { today } = await branchToday(this.prisma, dto.branchId, now);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.EmployeeWarningWhereInput = {
      branchId: dto.branchId,
      ...(dto.employeeProfileId
        ? { employeeProfileId: dto.employeeProfileId }
        : {}),
      ...(dto.counting
        ? {
            status: "ISSUED",
            OR: [{ endsOn: null }, { endsOn: { gte: toDbDate(today) } }],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.employeeWarning.count({ where }),
      this.prisma.employeeWarning.findMany({
        where,
        include: WARNING_INCLUDE,
        orderBy: [{ happenedOn: "desc" }, { issuedAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
    ]);
    return {
      items: await this.views(this.prisma, actor, rows, today),
      total,
      page,
      pageSize,
    };
  }

  // One employee's warnings, from the branches given; for their file and for themselves.
  async forEmployee(
    actor: StaffContext,
    employeeProfileId: string,
    branches: readonly string[] | "all",
    today: string,
  ): Promise<WarningResponse[]> {
    const rows = await this.prisma.employeeWarning.findMany({
      where: {
        employeeProfileId,
        ...(branches === "all" ? {} : { branchId: { in: [...branches] } }),
      },
      include: WARNING_INCLUDE,
      orderBy: [{ happenedOn: "desc" }, { issuedAt: "desc" }, { id: "asc" }],
      take: 100,
    });
    return this.views(this.prisma, actor, rows, today);
  }

  staff(actor: StaffContext, branchId: string): Promise<PlanEmployee[]> {
    return branchStaff(this.prisma, actor, branchId);
  }

  async issue(
    actor: StaffContext,
    dto: IssueWarningDto,
    now = new Date(),
  ): Promise<WarningResponse> {
    assertBranch(actor, dto.branchId);
    const happenedOn = dayOrNull(dto.happenedOn) as Date;
    const endsOn = dayOrNull(dto.endsOn);
    return this.prisma.$transaction(async (tx) => {
      const { today } = await branchToday(tx, dto.branchId, now, true);
      if (dto.happenedOn > today)
        throw new BadRequestException("The day it happened is in the future");
      if (dto.endsOn && dto.endsOn < today)
        throw new BadRequestException("The last day it counts has passed");
      const { fields } = await loadScreenLayout(tx, "people");
      if (fields.warningAction === "REQUIRED" && !dto.requiredAction)
        throw new BadRequestException("Write what the employee has to do");
      if (fields.warningEndsOn === "REQUIRED" && !dto.endsOn)
        throw new BadRequestException("Write the last day the warning counts");
      await assertWorksAt(tx, dto.branchId, [dto.employeeProfileId], today);
      if ((await ownProfileId(tx, actor)) === dto.employeeProfileId)
        throw new ForbiddenException("Nobody issues a warning to themself");
      const row = await tx.employeeWarning.create({
        data: {
          employeeProfileId: dto.employeeProfileId,
          branchId: dto.branchId,
          level: dto.level,
          happenedOn,
          reason: dto.reason,
          requiredAction: dto.requiredAction ?? null,
          endsOn,
          issuedById: actor.userId,
        },
        include: WARNING_INCLUDE,
      });
      await this.audit.record(
        {
          action: "HR_WARNING_ISSUED",
          entity: "employee_warning",
          entityId: row.id,
          branchId: row.branchId,
          data: {
            employeeProfileId: row.employeeProfileId,
            level: row.level,
            happenedOn: dto.happenedOn,
            endsOn: dto.endsOn ?? null,
          },
        },
        tx,
      );
      return (await this.views(tx, actor, [row], today))[0] as WarningResponse;
    });
  }

  async withdraw(
    actor: StaffContext,
    id: string,
    dto: WithdrawWarningDto,
    now = new Date(),
  ): Promise<WarningResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_warnings WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.employeeWarning.findFirst({
        where: { id, ...branchFilter(actor) },
        include: WARNING_INCLUDE,
      });
      if (!before) throw new NotFoundException("Warning not found");
      if (before.employeeProfile.userId === actor.userId)
        throw new ForbiddenException("Nobody withdraws their own warning");
      if (before.status !== "ISSUED")
        throw new ConflictException("This warning is already withdrawn");
      const { today } = await branchToday(tx, before.branchId, now);
      const row = await tx.employeeWarning.update({
        where: { id },
        data: {
          status: "WITHDRAWN",
          withdrawnById: actor.userId,
          withdrawnAt: now,
          withdrawnReason: dto.reason,
        },
        include: WARNING_INCLUDE,
      });
      await this.audit.record(
        {
          action: "HR_WARNING_WITHDRAWN",
          entity: "employee_warning",
          entityId: id,
          branchId: row.branchId,
          data: {
            employeeProfileId: row.employeeProfileId,
            reason: dto.reason,
          },
        },
        tx,
      );
      return (await this.views(tx, actor, [row], today))[0] as WarningResponse;
    });
  }

  // The employee's own act: they saw it. It is not agreement, and they may write their side once.
  async acknowledge(
    actor: StaffContext,
    id: string,
    dto: AcknowledgeWarningDto,
    now = new Date(),
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employee_warnings WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.employeeWarning.findFirst({
        where: { id, employeeProfile: { userId: actor.userId } },
      });
      if (!row) throw new NotFoundException("Warning not found");
      if (row.status !== "ISSUED")
        throw new ConflictException("This warning was withdrawn");
      if (row.acknowledgedAt)
        throw new ConflictException("You already confirmed this warning");
      await tx.employeeWarning.update({
        where: { id },
        data: { acknowledgedAt: now, employeeReply: dto.reply ?? null },
      });
      await this.audit.record(
        {
          action: "HR_WARNING_ACKNOWLEDGED",
          entity: "employee_warning",
          entityId: id,
          branchId: row.branchId,
          data: {
            employeeProfileId: row.employeeProfileId,
            withReply: Boolean(dto.reply),
          },
        },
        tx,
      );
    });
  }

  private async views(
    db: Tx | PrismaService,
    actor: StaffContext,
    rows: WarningRecord[],
    today: string,
  ): Promise<WarningResponse[]> {
    const person: (id: string) => PersonName = await staffNames(
      db,
      rows.flatMap((r) => [r.issuedById, r.withdrawnById]),
    );
    return rows.map((r) => {
      const endsOn = r.endsOn ? fromDbDate(r.endsOn) : null;
      return {
        id: r.id,
        employee: {
          employeeProfileId: r.employeeProfileId,
          fullName: r.employeeProfile.fullName,
        },
        branchId: r.branchId,
        branchName: r.branch.name,
        level: r.level as WarningLevel,
        happenedOn: fromDbDate(r.happenedOn),
        reason: r.reason,
        requiredAction: r.requiredAction,
        endsOn,
        status: r.status as WarningResponse["status"],
        counts: warningCounts({ status: r.status, endsOn }, today),
        issuedBy: person(r.issuedById),
        issuedAt: r.issuedAt.toISOString(),
        acknowledgedAt: r.acknowledgedAt?.toISOString() ?? null,
        employeeReply: r.employeeReply,
        withdrawnBy: r.withdrawnById ? person(r.withdrawnById) : null,
        withdrawnAt: r.withdrawnAt?.toISOString() ?? null,
        withdrawnReason: r.withdrawnReason,
        canWithdraw:
          r.status === "ISSUED" &&
          r.employeeProfile.userId !== actor.userId &&
          hasPermission(actor, "hr.warnings.manage", r.branchId),
      };
    });
  }
}
