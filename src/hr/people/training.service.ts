import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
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
import type { PlanEmployee } from "../shifts.service";
import {
  assertWorksAt,
  branchStaff,
  branchToday,
  dayOrNull,
  staffNames,
  type Tx,
} from "./people.common";
import type {
  AssignTrainingDto,
  CompleteTrainingDto,
  CreateCourseDto,
  ListAssignmentsDto,
  UpdateCourseDto,
} from "./people.dto";
import type {
  AssignTrainingResponse,
  AssignmentResponse,
  CourseResponse,
} from "./people.response";
import { addMonths, trainingState } from "./people.rules";

// HR-PEOPLE-09: courses, and who has to take them. The employee says they finished; a manager confirms with the day and
// a score when there is one. A course with a validity writes the last day of its certificate, and the employee can then
// be given the course again.

const COURSE_SELECT = {
  id: true,
  name: true,
  description: true,
  link: true,
  validMonths: true,
  isActive: true,
} as const;

const ASSIGNMENT_INCLUDE = {
  course: { select: { id: true, name: true, link: true, validMonths: true } },
  employeeProfile: { select: { fullName: true, userId: true } },
} satisfies Prisma.TrainingAssignmentInclude;
type AssignmentRecord = Prisma.TrainingAssignmentGetPayload<{
  include: typeof ASSIGNMENT_INCLUDE;
}>;

@Injectable()
export class TrainingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  courses(): Promise<CourseResponse[]> {
    return this.prisma.trainingCourse.findMany({
      select: COURSE_SELECT,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 500,
    });
  }

  async createCourse(dto: CreateCourseDto): Promise<CourseResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, dto.name, null);
      const row = await tx.trainingCourse.create({
        data: {
          name: dto.name,
          description: dto.description ?? null,
          link: dto.link ?? null,
          validMonths: dto.validMonths ?? null,
        },
        select: COURSE_SELECT,
      });
      await this.audit.record(
        {
          action: "HR_COURSE_CREATED",
          entity: "training_course",
          entityId: row.id,
          data: { name: row.name, validMonths: row.validMonths },
        },
        tx,
      );
      return row;
    });
  }

  async updateCourse(
    id: string,
    dto: UpdateCourseDto,
  ): Promise<CourseResponse> {
    if (Object.values(dto).every((v) => v === undefined))
      throw new BadRequestException("Change at least one field");
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.trainingCourse.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!before) throw new NotFoundException("Course not found");
      if (dto.name) await this.assertNameFree(tx, dto.name, id);
      const row = await tx.trainingCourse.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          link: dto.link,
          validMonths: dto.validMonths,
          isActive: dto.isActive,
        },
        select: COURSE_SELECT,
      });
      await this.audit.record(
        {
          action: "HR_COURSE_UPDATED",
          entity: "training_course",
          entityId: id,
          data: {
            name: row.name,
            validMonths: row.validMonths,
            isActive: row.isActive,
          },
        },
        tx,
      );
      return row;
    });
  }

  async list(actor: StaffContext, dto: ListAssignmentsDto, now = new Date()) {
    assertBranch(actor, dto.branchId);
    const { today } = await branchToday(this.prisma, dto.branchId, now);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const where: Prisma.TrainingAssignmentWhereInput = {
      branchId: dto.branchId,
      ...(dto.courseId ? { courseId: dto.courseId } : {}),
      ...(dto.show === "OPEN" ? { status: "ASSIGNED" } : {}),
      ...(dto.show === "REPORTED"
        ? { status: "ASSIGNED", reportedAt: { not: null } }
        : {}),
      ...(dto.show === "COMPLETED" ? { status: "COMPLETED" } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.trainingAssignment.count({ where }),
      this.prisma.trainingAssignment.findMany({
        where,
        include: ASSIGNMENT_INCLUDE,
        orderBy: [
          { status: "asc" },
          { dueOn: { sort: "asc", nulls: "last" } },
          { assignedAt: "desc" },
          { id: "asc" },
        ],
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

  // One employee's training, from the branches given; for their file and for themselves.
  async forEmployee(
    actor: StaffContext,
    employeeProfileId: string,
    branches: readonly string[] | "all",
    today: string,
  ): Promise<AssignmentResponse[]> {
    const rows = await this.prisma.trainingAssignment.findMany({
      where: {
        employeeProfileId,
        status: { not: "CANCELLED" },
        ...(branches === "all" ? {} : { branchId: { in: [...branches] } }),
      },
      include: ASSIGNMENT_INCLUDE,
      orderBy: [{ status: "asc" }, { assignedAt: "desc" }, { id: "asc" }],
      take: 100,
    });
    return this.views(this.prisma, actor, rows, today);
  }

  staff(actor: StaffContext, branchId: string): Promise<PlanEmployee[]> {
    return branchStaff(this.prisma, actor, branchId);
  }

  async assign(
    actor: StaffContext,
    dto: AssignTrainingDto,
    now = new Date(),
  ): Promise<AssignTrainingResponse> {
    assertBranch(actor, dto.branchId);
    const dueOn = dayOrNull(dto.dueOn);
    return this.prisma.$transaction(async (tx) => {
      const { today } = await branchToday(tx, dto.branchId, now, true);
      if (dto.dueOn && dto.dueOn < today)
        throw new BadRequestException("The last day to finish has passed");
      const course = await tx.trainingCourse.findUnique({
        where: { id: dto.courseId },
        select: { id: true, isActive: true },
      });
      if (!course?.isActive)
        throw new NotFoundException("Course not found or not in use");
      await assertWorksAt(tx, dto.branchId, dto.employeeProfileIds, today);
      // Locking the employees (in one order) keeps two managers from giving the same course twice.
      const ids = [...dto.employeeProfileIds].sort();
      await tx.$queryRaw`SELECT id FROM employee_profiles WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
      const open = await tx.trainingAssignment.findMany({
        where: {
          courseId: course.id,
          employeeProfileId: { in: ids },
          status: "ASSIGNED",
        },
        select: {
          employeeProfileId: true,
          employeeProfile: { select: { fullName: true } },
        },
      });
      const busy = new Set(open.map((o) => o.employeeProfileId));
      const fresh = ids.filter((id) => !busy.has(id));
      if (fresh.length > 0) {
        await tx.trainingAssignment.createMany({
          data: fresh.map((employeeProfileId) => ({
            courseId: course.id,
            employeeProfileId,
            branchId: dto.branchId,
            dueOn,
            assignedById: actor.userId,
          })),
        });
        await this.audit.record(
          {
            action: "HR_TRAINING_ASSIGNED",
            entity: "training_course",
            entityId: course.id,
            branchId: dto.branchId,
            data: { employeeProfileIds: fresh, dueOn: dto.dueOn ?? null },
          },
          tx,
        );
      }
      return {
        assigned: fresh.length,
        skipped: open.map((o) => ({
          employeeProfileId: o.employeeProfileId,
          fullName: o.employeeProfile.fullName,
        })),
      };
    });
  }

  async complete(
    actor: StaffContext,
    id: string,
    dto: CompleteTrainingDto,
    now = new Date(),
  ): Promise<AssignmentResponse> {
    const completedOn = dayOrNull(dto.completedOn) as Date;
    return this.decide(
      actor,
      id,
      "HR_TRAINING_COMPLETED",
      now,
      (row, today) => {
        if (dto.completedOn > today)
          throw new BadRequestException(
            "The day of completion is in the future",
          );
        const months = row.course.validMonths;
        return {
          status: "COMPLETED",
          completedOn,
          score: dto.score ?? null,
          note: dto.note ?? null,
          validUntil: months
            ? toDbDate(addMonths(dto.completedOn, months))
            : null,
        };
      },
    );
  }

  cancel(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<AssignmentResponse> {
    return this.decide(actor, id, "HR_TRAINING_CANCELLED", now, () => ({
      status: "CANCELLED",
    }));
  }

  // The employee's own act: they say they finished. A manager confirms it.
  async report(
    actor: StaffContext,
    id: string,
    now = new Date(),
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM training_assignments WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.trainingAssignment.findFirst({
        where: { id, employeeProfile: { userId: actor.userId } },
      });
      if (!row) throw new NotFoundException("Training not found");
      if (row.status !== "ASSIGNED" || row.reportedAt)
        throw new ConflictException("This training is already reported");
      await tx.trainingAssignment.update({
        where: { id },
        data: { reportedAt: now },
      });
      await this.audit.record(
        {
          action: "HR_TRAINING_REPORTED",
          entity: "training_assignment",
          entityId: id,
          branchId: row.branchId,
          data: { courseId: row.courseId },
        },
        tx,
      );
    });
  }

  private async decide(
    actor: StaffContext,
    id: string,
    action: string,
    now: Date,
    change: (
      row: AssignmentRecord,
      today: string,
    ) => Prisma.TrainingAssignmentUpdateInput,
  ): Promise<AssignmentResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM training_assignments WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.trainingAssignment.findFirst({
        where: { id, ...branchFilter(actor) },
        include: ASSIGNMENT_INCLUDE,
      });
      if (!before) throw new NotFoundException("Training not found");
      if (before.employeeProfile.userId === actor.userId)
        throw new ForbiddenException("Somebody else confirms your training");
      if (before.status !== "ASSIGNED")
        throw new ConflictException("This training is already closed");
      const { today } = await branchToday(tx, before.branchId, now);
      const row = await tx.trainingAssignment.update({
        where: { id },
        data: {
          ...change(before, today),
          decidedById: actor.userId,
          decidedAt: now,
        },
        include: ASSIGNMENT_INCLUDE,
      });
      await this.audit.record(
        {
          action,
          entity: "training_assignment",
          entityId: id,
          branchId: row.branchId,
          data: {
            employeeProfileId: row.employeeProfileId,
            courseId: row.courseId,
            score: row.score,
          },
        },
        tx,
      );
      return (
        await this.views(tx, actor, [row], today)
      )[0] as AssignmentResponse;
    });
  }

  private async views(
    db: Tx | PrismaService,
    actor: StaffContext,
    rows: AssignmentRecord[],
    today: string,
  ): Promise<AssignmentResponse[]> {
    const person = await staffNames(
      db,
      rows.map((r) => r.assignedById),
    );
    return rows.map((r) => {
      const dueOn = r.dueOn ? fromDbDate(r.dueOn) : null;
      const validUntil = r.validUntil ? fromDbDate(r.validUntil) : null;
      return {
        id: r.id,
        course: { id: r.course.id, name: r.course.name, link: r.course.link },
        employee: {
          employeeProfileId: r.employeeProfileId,
          fullName: r.employeeProfile.fullName,
        },
        branchId: r.branchId,
        dueOn,
        state: trainingState(
          { status: r.status, dueOn, reportedAt: r.reportedAt, validUntil },
          today,
        ),
        assignedBy: person(r.assignedById),
        assignedAt: r.assignedAt.toISOString(),
        reportedAt: r.reportedAt?.toISOString() ?? null,
        completedOn: r.completedOn ? fromDbDate(r.completedOn) : null,
        score: r.score,
        note: r.note,
        validUntil,
        canDecide:
          r.status === "ASSIGNED" &&
          r.employeeProfile.userId !== actor.userId &&
          hasPermission(actor, "hr.training.manage", r.branchId),
      };
    });
  }

  private async assertNameFree(
    tx: Tx,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const same = await tx.trainingCourse.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (same) throw new ConflictException("A course already has this name");
  }
}
