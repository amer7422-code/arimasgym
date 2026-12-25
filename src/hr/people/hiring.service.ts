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
import { fromDbDate, isDateString } from "../../common/dates";
import { pageWindow } from "../../common/pagination";
import { PrismaService } from "../../prisma/prisma.service";
import { loadScreenLayout } from "../../screen-layouts/screen-layouts";
import { EmployeesService } from "../employees.service";
import {
  FILE_INFO,
  branchToday,
  dayOrNull,
  readFile,
  saveFile,
  staffNames,
  type Tx,
} from "./people.common";
import type {
  CreateApplicantDto,
  CreateOpeningDto,
  HireApplicantDto,
  ListApplicantsDto,
  ListOpeningsDto,
  MoveApplicantDto,
  SetApplicantCvDto,
  UpdateApplicantDto,
  UpdateOpeningDto,
} from "./people.dto";
import type {
  ApplicantResponse,
  ApplicantRow,
  HrFileContent,
  OpeningResponse,
} from "./people.response";
import {
  APPLICANT_STAGES,
  canMoveApplicant,
  type ApplicantStage,
} from "./people.rules";

// HR-PEOPLE-09: vacancies and the people who applied. Every step of an applicant is kept in job_applicant_events. Hiring
// ends in the club's normal employee file: either the login account just made on the add-staff screen, or an employee
// file without a login made here through EmployeesService.

const APPLICANT_INCLUDE = {
  opening: { select: { title: true, branchId: true } },
  cvFile: FILE_INFO,
} satisfies Prisma.JobApplicantInclude;
type ApplicantRecord = Prisma.JobApplicantGetPayload<{
  include: typeof APPLICANT_INCLUDE;
}>;

// The vacancies of the branches this request may touch.
function openingScope(actor: StaffContext): Prisma.JobOpeningWhereInput {
  return actor.branchScope.kind === "all"
    ? {}
    : { branchId: { in: actor.branchScope.branchIds } };
}

function applicantRow(row: ApplicantRecord): ApplicantRow {
  return {
    id: row.id,
    openingId: row.openingId,
    openingTitle: row.opening.title,
    branchId: row.opening.branchId,
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    source: row.source,
    note: row.note,
    stage: row.stage as ApplicantStage,
    interviewAt: row.interviewAt?.toISOString() ?? null,
    rating: row.rating,
    cv: row.cvFile,
    employeeProfileId: row.employeeProfileId,
    createdAt: row.createdAt.toISOString(),
    stageChangedAt: row.stageChangedAt.toISOString(),
  };
}

@Injectable()
export class HiringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly employees: EmployeesService,
  ) {}

  async openings(
    actor: StaffContext,
    dto: ListOpeningsDto,
  ): Promise<OpeningResponse[]> {
    assertBranch(actor, dto.branchId);
    const rows = await this.prisma.jobOpening.findMany({
      where: {
        branchId: dto.branchId,
        ...(dto.status ? { status: dto.status } : {}),
      },
      orderBy: [{ status: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
    return this.withStages(this.prisma, rows);
  }

  async createOpening(
    actor: StaffContext,
    dto: CreateOpeningDto,
    now = new Date(),
  ): Promise<OpeningResponse> {
    assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      const { today } = await branchToday(tx, dto.branchId, now, true);
      if (dto.closesOn && dto.closesOn < today)
        throw new BadRequestException("The closing day has already passed");
      const row = await tx.jobOpening.create({
        data: {
          branchId: dto.branchId,
          title: dto.title,
          classification: dto.classification ?? null,
          positions: dto.positions,
          description: dto.description ?? null,
          closesOn: dayOrNull(dto.closesOn),
          createdById: actor.userId,
        },
      });
      await this.audit.record(
        {
          action: "HR_OPENING_CREATED",
          entity: "job_opening",
          entityId: row.id,
          branchId: row.branchId,
          data: { title: row.title, positions: row.positions },
        },
        tx,
      );
      return (await this.withStages(tx, [row]))[0] as OpeningResponse;
    });
  }

  async updateOpening(
    actor: StaffContext,
    id: string,
    dto: UpdateOpeningDto,
  ): Promise<OpeningResponse> {
    if (Object.values(dto).every((v) => v === undefined))
      throw new BadRequestException("Change at least one field");
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockOpening(tx, actor, id);
      const closing = dto.status === "CLOSED" && before.status === "OPEN";
      const opening = dto.status === "OPEN" && before.status === "CLOSED";
      const row = await tx.jobOpening.update({
        where: { id },
        data: {
          title: dto.title,
          classification: dto.classification,
          positions: dto.positions,
          description: dto.description,
          ...(dto.closesOn === undefined
            ? {}
            : { closesOn: dayOrNull(dto.closesOn) }),
          status: dto.status,
          ...(closing ? { closedAt: new Date() } : {}),
          ...(opening ? { closedAt: null } : {}),
        },
      });
      await this.audit.record(
        {
          action: closing
            ? "HR_OPENING_CLOSED"
            : opening
              ? "HR_OPENING_REOPENED"
              : "HR_OPENING_UPDATED",
          entity: "job_opening",
          entityId: id,
          branchId: row.branchId,
          data: { title: row.title, positions: row.positions },
        },
        tx,
      );
      return (await this.withStages(tx, [row]))[0] as OpeningResponse;
    });
  }

  async applicants(actor: StaffContext, dto: ListApplicantsDto) {
    assertBranch(actor, dto.branchId);
    const { page, pageSize, skip, take } = pageWindow(dto);
    const q = dto.q ?? "";
    const where: Prisma.JobApplicantWhereInput = {
      opening: { branchId: dto.branchId },
      ...(dto.openingId ? { openingId: dto.openingId } : {}),
      ...(dto.stage ? { stage: dto.stage } : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" as const } },
              { phone: { contains: q } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.jobApplicant.count({ where }),
      this.prisma.jobApplicant.findMany({
        where,
        include: APPLICANT_INCLUDE,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
    ]);
    return { items: rows.map(applicantRow), total, page, pageSize };
  }

  applicant(actor: StaffContext, id: string): Promise<ApplicantResponse> {
    return this.applicantView(this.prisma, actor, id);
  }

  async addApplicant(
    actor: StaffContext,
    dto: CreateApplicantDto,
  ): Promise<ApplicantResponse> {
    return this.prisma.$transaction(async (tx) => {
      const opening = await this.lockOpening(tx, actor, dto.openingId);
      if (opening.status !== "OPEN")
        throw new ConflictException("This vacancy is closed");
      const { fields } = await loadScreenLayout(tx, "people");
      if (fields.applicantEmail === "REQUIRED" && !dto.email)
        throw new BadRequestException("Write the applicant's e-mail");
      if (fields.applicantSource === "REQUIRED" && !dto.source)
        throw new BadRequestException("Write where the applicant came from");
      if (fields.applicantCv === "REQUIRED" && !dto.cv)
        throw new BadRequestException("Add the applicant's CV");
      const same = await tx.jobApplicant.findFirst({
        where: { openingId: opening.id, phone: dto.phone },
        select: { id: true },
      });
      if (same)
        throw new ConflictException(
          "This phone number already applied for this vacancy",
        );
      const cvFileId = dto.cv ? await saveFile(tx, actor, dto.cv) : null;
      const row = await tx.jobApplicant.create({
        data: {
          openingId: opening.id,
          fullName: dto.fullName,
          phone: dto.phone,
          email: dto.email ?? null,
          source: dto.source ?? null,
          note: dto.note ?? null,
          cvFileId,
          createdById: actor.userId,
          events: { create: { toStage: "NEW", byId: actor.userId } },
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: "HR_APPLICANT_ADDED",
          entity: "job_applicant",
          entityId: row.id,
          branchId: opening.branchId,
          data: { openingId: opening.id, withCv: cvFileId !== null },
        },
        tx,
      );
      return this.applicantView(tx, actor, row.id);
    });
  }

  async updateApplicant(
    actor: StaffContext,
    id: string,
    dto: UpdateApplicantDto,
  ): Promise<ApplicantResponse> {
    const changed = Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);
    if (changed.length === 0)
      throw new BadRequestException("Change at least one field");
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockApplicant(tx, actor, id);
      if (dto.phone && dto.phone !== before.phone) {
        const same = await tx.jobApplicant.findFirst({
          where: {
            openingId: before.openingId,
            phone: dto.phone,
            id: { not: id },
          },
          select: { id: true },
        });
        if (same)
          throw new ConflictException(
            "This phone number already applied for this vacancy",
          );
      }
      await tx.jobApplicant.update({
        where: { id },
        data: {
          fullName: dto.fullName,
          phone: dto.phone,
          email: dto.email,
          source: dto.source,
          note: dto.note,
          rating: dto.rating,
        },
      });
      await this.audit.record(
        {
          action: "HR_APPLICANT_UPDATED",
          entity: "job_applicant",
          entityId: id,
          branchId: before.branchId,
          data: { changed },
        },
        tx,
      );
      return this.applicantView(tx, actor, id);
    });
  }

  async setCv(
    actor: StaffContext,
    id: string,
    dto: SetApplicantCvDto,
  ): Promise<ApplicantResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockApplicant(tx, actor, id);
      const cvFileId = dto.file ? await saveFile(tx, actor, dto.file) : null;
      await tx.jobApplicant.update({ where: { id }, data: { cvFileId } });
      if (before.cvFileId)
        await tx.hrFile.delete({ where: { id: before.cvFileId } });
      await this.audit.record(
        {
          action: cvFileId ? "HR_APPLICANT_CV_SET" : "HR_APPLICANT_CV_REMOVED",
          entity: "job_applicant",
          entityId: id,
          branchId: before.branchId,
        },
        tx,
      );
      return this.applicantView(tx, actor, id);
    });
  }

  async cv(actor: StaffContext, id: string): Promise<HrFileContent> {
    const row = await this.prisma.jobApplicant.findFirst({
      where: { id, opening: openingScope(actor) },
      select: { cvFileId: true },
    });
    if (!row) throw new NotFoundException("Applicant not found");
    return readFile(this.prisma, row.cvFileId);
  }

  async move(
    actor: StaffContext,
    id: string,
    dto: MoveApplicantDto,
  ): Promise<ApplicantResponse> {
    if (dto.interviewAt && dto.stage !== "INTERVIEW")
      throw new BadRequestException(
        "An interview time goes with the interview stage",
      );
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockApplicant(tx, actor, id);
      // The interview stage can be written again to change its time.
      const sameInterview =
        before.stage === "INTERVIEW" && dto.stage === "INTERVIEW";
      if (!sameInterview && !canMoveApplicant(before.stage, dto.stage))
        throw new ConflictException(
          before.stage === "HIRED"
            ? "A hired applicant is on the staff now"
            : "The applicant is already in this stage",
        );
      const now = new Date();
      await tx.jobApplicant.update({
        where: { id },
        data: {
          stage: dto.stage,
          stageChangedAt: sameInterview ? undefined : now,
          ...(dto.stage === "INTERVIEW"
            ? {
                interviewAt: dto.interviewAt ? new Date(dto.interviewAt) : null,
              }
            : {}),
        },
      });
      await this.step(
        tx,
        actor,
        before,
        dto.stage,
        dto.note ?? null,
        "HR_APPLICANT_MOVED",
      );
      return this.applicantView(tx, actor, id);
    });
  }

  async hire(
    actor: StaffContext,
    id: string,
    dto: HireApplicantDto,
  ): Promise<ApplicantResponse> {
    const makeFile = dto.title !== undefined || dto.startsOn !== undefined;
    if (makeFile && (!dto.title || !dto.startsOn))
      throw new BadRequestException("Write the job title and the first day");
    if (makeFile && dto.userId)
      throw new BadRequestException(
        "Name the login account or make an employee file, not both",
      );
    if (dto.startsOn && !isDateString(dto.startsOn))
      throw new BadRequestException("startsOn must be a calendar date");
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockApplicant(tx, actor, id);
      if (before.stage === "HIRED")
        throw new ConflictException("This applicant is already hired");
      let employeeProfileId: string | null = null;
      if (dto.userId) {
        const profile = await tx.employeeProfile.findUnique({
          where: { userId: dto.userId },
          select: {
            id: true,
            jobApplications: { select: { id: true }, take: 1 },
            employmentPeriods: {
              where: { placements: { some: { branchId: before.branchId } } },
              select: { id: true },
              take: 1,
            },
          },
        });
        if (!profile || profile.employmentPeriods.length === 0)
          throw new BadRequestException(
            "This account has no employee file at the branch",
          );
        if (profile.jobApplications.length > 0)
          throw new ConflictException(
            "This employee file belongs to another applicant",
          );
        employeeProfileId = profile.id;
      } else if (dto.title && dto.startsOn) {
        if (!hasPermission(actor, "hr.employee.manage", before.branchId))
          throw new ForbiddenException(
            "Making an employee file needs hr.employee.manage",
          );
        const made = await this.employees.createWithoutLoginInTransaction(tx, {
          fullName: before.fullName,
          branchId: before.branchId,
          title: dto.title,
          startsOn: dto.startsOn,
        });
        employeeProfileId = made.id;
      }
      await tx.jobApplicant.update({
        where: { id },
        data: { stage: "HIRED", stageChangedAt: new Date(), employeeProfileId },
      });
      await this.step(
        tx,
        actor,
        before,
        "HIRED",
        dto.note ?? null,
        "HR_APPLICANT_HIRED",
        employeeProfileId,
      );
      return this.applicantView(tx, actor, id);
    });
  }

  private async step(
    tx: Tx,
    actor: StaffContext,
    before: { id: string; stage: string; branchId: string },
    toStage: ApplicantStage,
    note: string | null,
    action: string,
    employeeProfileId: string | null = null,
  ): Promise<void> {
    await tx.jobApplicantEvent.create({
      data: {
        applicantId: before.id,
        fromStage: before.stage,
        toStage,
        note,
        byId: actor.userId,
      },
    });
    await this.audit.record(
      {
        action,
        entity: "job_applicant",
        entityId: before.id,
        branchId: before.branchId,
        data: { from: before.stage, to: toStage, employeeProfileId },
      },
      tx,
    );
  }

  // Row locks keep two people from moving one applicant, or closing a vacancy, at the same moment.
  private async lockOpening(tx: Tx, actor: StaffContext, id: string) {
    await tx.$queryRaw`SELECT id FROM job_openings WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.jobOpening.findFirst({
      where: { id, ...branchFilter(actor) },
    });
    if (!row) throw new NotFoundException("Vacancy not found");
    return row;
  }

  private async lockApplicant(tx: Tx, actor: StaffContext, id: string) {
    await tx.$queryRaw`SELECT id FROM job_applicants WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.jobApplicant.findFirst({
      where: { id, opening: openingScope(actor) },
      include: { opening: { select: { branchId: true } } },
    });
    if (!row) throw new NotFoundException("Applicant not found");
    return { ...row, branchId: row.opening.branchId };
  }

  private async applicantView(
    db: Tx | PrismaService,
    actor: StaffContext,
    id: string,
  ): Promise<ApplicantResponse> {
    const row = await db.jobApplicant.findFirst({
      where: { id, opening: openingScope(actor) },
      include: {
        ...APPLICANT_INCLUDE,
        events: { orderBy: [{ at: "asc" }, { id: "asc" }] },
      },
    });
    if (!row) throw new NotFoundException("Applicant not found");
    const person = await staffNames(
      db,
      row.events.map((e) => e.byId),
    );
    const branchId = row.opening.branchId;
    const manage = hasPermission(actor, "hr.hiring.manage", branchId);
    const open = manage && row.stage !== "HIRED";
    return {
      ...applicantRow(row),
      history: row.events.map((e) => ({
        id: e.id,
        fromStage: e.fromStage as ApplicantStage | null,
        toStage: e.toStage as ApplicantStage,
        note: e.note,
        by: person(e.byId),
        at: e.at.toISOString(),
      })),
      actions: {
        edit: manage,
        hire: open,
        createEmployeeFile:
          open && hasPermission(actor, "hr.employee.manage", branchId),
      },
    };
  }

  private async withStages(
    db: Tx | PrismaService,
    rows: Prisma.JobOpeningGetPayload<object>[],
  ): Promise<OpeningResponse[]> {
    const counts =
      rows.length === 0
        ? []
        : await db.jobApplicant.groupBy({
            by: ["openingId", "stage"],
            where: { openingId: { in: rows.map((r) => r.id) } },
            _count: { _all: true },
          });
    return rows.map((row) => {
      const stages = Object.fromEntries(
        APPLICANT_STAGES.map((stage) => [stage, 0]),
      ) as Record<ApplicantStage, number>;
      for (const c of counts)
        if (c.openingId === row.id)
          stages[c.stage as ApplicantStage] = c._count._all;
      return {
        id: row.id,
        branchId: row.branchId,
        title: row.title,
        classification: row.classification,
        positions: row.positions,
        description: row.description,
        closesOn: row.closesOn ? fromDbDate(row.closesOn) : null,
        status: row.status as OpeningResponse["status"],
        createdAt: row.createdAt.toISOString(),
        stages,
      };
    });
  }
}
