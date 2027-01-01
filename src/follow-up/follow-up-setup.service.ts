import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type FollowUpTemplate } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  hasPermission,
  holdsAtOrganizationLevel,
  type StaffContext,
} from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import type {
  FollowUpSequencesQueryDto,
  SaveFollowUpSequenceDto,
  SaveFollowUpSettingsDto,
  SaveFollowUpTemplateDto,
} from "./follow-up.dto";
import type {
  FollowUpSequenceResponse,
  FollowUpSequencesResponse,
  FollowUpSettingsResponse,
  FollowUpTemplateResponse,
  FollowUpTemplatesResponse,
} from "./follow-up.response";
import {
  readSteps,
  STARTER_TEMPLATES,
  stepsInOrder,
  unknownPlaceholders,
  type Situation,
} from "./follow-up.rules";

// FOLLOW-UP-01: what the club writes once: the ready texts, the steps, and the rules of the on-time report. One club has one
// set of texts, so writing them is an organization-level right, and so are the steps and the rules.

const SEQUENCE_PARTS = {
  branch: { select: { name: true } },
  _count: { select: { runs: { where: { status: "RUNNING" } } } },
} satisfies Prisma.FollowUpSequenceInclude;
type SequenceRow = Prisma.FollowUpSequenceGetPayload<{
  include: typeof SEQUENCE_PARTS;
}>;

@Injectable()
export class FollowUpSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Ready texts ----------

  async templates(actor: StaffContext): Promise<FollowUpTemplatesResponse> {
    const manage = holdsAtOrganizationLevel(actor, "followup.template.manage");
    if (!manage) assertWorksOnFollowUps(actor);
    const rows = await this.prisma.followUpTemplate.findMany({
      where: manage ? {} : { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return { templates: rows.map(templateView), actions: { manage } };
  }

  async createTemplate(
    actor: StaffContext,
    dto: SaveFollowUpTemplateDto,
  ): Promise<FollowUpTemplateResponse> {
    this.assertBody(dto.body);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.followUpTemplate.create({
        data: {
          situation: dto.situation,
          title: dto.title,
          body: dto.body,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      await this.recordTemplate(tx, "FOLLOW_UP_TEMPLATE_CREATED", row);
      return templateView(row);
    });
  }

  async updateTemplate(
    actor: StaffContext,
    id: string,
    dto: SaveFollowUpTemplateDto,
  ): Promise<FollowUpTemplateResponse> {
    this.assertBody(dto.body);
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.followUpTemplate.count({ where: { id } });
      if (found === 0) throw new NotFoundException("Text not found");
      const row = await tx.followUpTemplate.update({
        where: { id },
        data: {
          situation: dto.situation,
          title: dto.title,
          body: dto.body,
          isActive: dto.isActive,
          sortOrder: dto.sortOrder,
          updatedById: actor.userId,
        },
      });
      await this.recordTemplate(tx, "FOLLOW_UP_TEMPLATE_UPDATED", row);
      return templateView(row);
    });
  }

  /** A step that used the text goes on without one. */
  async removeTemplate(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.followUpTemplate.findUnique({ where: { id } });
      if (!row) throw new NotFoundException("Text not found");
      await tx.followUpTemplate.delete({ where: { id } });
      await this.recordTemplate(tx, "FOLLOW_UP_TEMPLATE_DELETED", row);
    });
  }

  /** Adds the texts that come with the app, for each situation that has none yet. */
  async addStarterTemplates(
    actor: StaffContext,
  ): Promise<FollowUpTemplatesResponse> {
    await this.prisma.$transaction(async (tx) => {
      const have = new Set(
        (
          await tx.followUpTemplate.findMany({ select: { situation: true } })
        ).map((row) => row.situation),
      );
      const missing = STARTER_TEMPLATES.filter(
        (one) => !have.has(one.situation),
      );
      if (missing.length === 0) return;
      await tx.followUpTemplate.createMany({
        data: missing.map((one, index) => ({
          ...one,
          sortOrder: have.size + index + 1,
          createdById: actor.userId,
          updatedById: actor.userId,
        })),
      });
      await this.audit.record(
        {
          action: "FOLLOW_UP_TEMPLATES_ADDED",
          entity: "follow_up_template",
          entityId: null,
          data: { situations: missing.map((one) => one.situation) },
        },
        tx,
      );
    });
    return this.templates(actor);
  }

  private assertBody(body: string): void {
    const unknown = unknownPlaceholders(body);
    if (unknown.length > 0)
      throw new BadRequestException(
        `The text has words between braces that nothing fills in: ${unknown.join(" ")}`,
      );
  }

  private recordTemplate(
    tx: Prisma.TransactionClient,
    action: string,
    row: FollowUpTemplate,
  ) {
    return this.audit.record(
      {
        action,
        entity: "follow_up_template",
        entityId: row.id,
        data: {
          situation: row.situation,
          title: row.title,
          isActive: row.isActive,
        },
      },
      tx,
    );
  }

  // ---------- Steps ----------

  async sequences(
    actor: StaffContext,
    q: FollowUpSequencesQueryDto,
  ): Promise<FollowUpSequencesResponse> {
    const manage = holdsAtOrganizationLevel(actor, "followup.settings.manage");
    if (q.branchId) assertBranch(actor, q.branchId);
    if (!manage) {
      if (!q.branchId) throw new BadRequestException("branchId is needed");
      assertWorksOnFollowUps(actor, q.branchId);
    }
    const rows = await this.prisma.followUpSequence.findMany({
      where: q.branchId
        ? {
            isActive: true,
            OR: [{ branchId: q.branchId }, { branchId: null }],
          }
        : {},
      include: SEQUENCE_PARTS,
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    });
    return { sequences: rows.map(sequenceView), actions: { manage } };
  }

  async createSequence(
    actor: StaffContext,
    dto: SaveFollowUpSequenceDto,
  ): Promise<FollowUpSequenceResponse> {
    return this.saving(async (tx) => {
      const data = await this.sequenceData(tx, actor, dto);
      const row = await tx.followUpSequence.create({
        data: {
          ...data,
          isActive: dto.isActive ?? true,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
        include: SEQUENCE_PARTS,
      });
      await this.recordSequence(tx, "FOLLOW_UP_SEQUENCE_CREATED", row);
      return sequenceView(row);
    });
  }

  /** Whoever is going through the steps already finishes them as they were when they started. */
  async updateSequence(
    actor: StaffContext,
    id: string,
    dto: SaveFollowUpSequenceDto,
  ): Promise<FollowUpSequenceResponse> {
    return this.saving(async (tx) => {
      const before = await tx.followUpSequence.findUnique({
        where: { id },
        include: SEQUENCE_PARTS,
      });
      if (!before) throw new NotFoundException("Steps not found");
      if (before.audience !== dto.audience && before._count.runs > 0)
        throw new ConflictException(
          "People are going through these steps, so whom they are for stays",
        );
      const row = await tx.followUpSequence.update({
        where: { id },
        data: {
          ...(await this.sequenceData(tx, actor, dto)),
          isActive: dto.isActive,
          updatedById: actor.userId,
        },
        include: SEQUENCE_PARTS,
      });
      await this.recordSequence(tx, "FOLLOW_UP_SEQUENCE_UPDATED", row);
      return sequenceView(row);
    });
  }

  async removeSequence(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.followUpSequence.findUnique({
        where: { id },
        include: SEQUENCE_PARTS,
      });
      if (!row) throw new NotFoundException("Steps not found");
      if ((await tx.followUpRun.count({ where: { sequenceId: id } })) > 0)
        throw new ConflictException(
          "People have gone through these steps: switch them off instead",
        );
      await tx.followUpSequence.delete({ where: { id } });
      await this.recordSequence(tx, "FOLLOW_UP_SEQUENCE_DELETED", row);
    });
  }

  private async sequenceData(
    tx: Prisma.TransactionClient,
    actor: StaffContext,
    dto: SaveFollowUpSequenceDto,
  ) {
    if (dto.starts === "NEW_LEAD" && dto.audience !== "LEAD")
      throw new BadRequestException("Only steps for leads start by themselves");
    if (!stepsInOrder(dto.steps))
      throw new BadRequestException(
        "A step cannot come before the one it follows",
      );
    if (dto.branchId) {
      assertBranch(actor, dto.branchId);
      const branch = await tx.branch.count({ where: { id: dto.branchId } });
      if (branch === 0) throw new NotFoundException("Branch not found");
    }
    const wanted = new Set(
      dto.steps.flatMap((step) => (step.templateId ? [step.templateId] : [])),
    );
    if (wanted.size > 0) {
      const found = await tx.followUpTemplate.count({
        where: { id: { in: [...wanted] } },
      });
      if (found !== wanted.size)
        throw new BadRequestException("A step names a text that is not there");
    }
    return {
      branchId: dto.branchId ?? null,
      name: dto.name,
      audience: dto.audience,
      starts: dto.starts,
      steps: dto.steps.map((step) => ({
        afterDays: step.afterDays,
        channel: step.channel,
        templateId: step.templateId ?? null,
        note: step.note ?? null,
      })),
    };
  }

  private recordSequence(
    tx: Prisma.TransactionClient,
    action: string,
    row: SequenceRow,
  ) {
    return this.audit.record(
      {
        action,
        entity: "follow_up_sequence",
        entityId: row.id,
        branchId: row.branchId,
        data: {
          name: row.name,
          audience: row.audience,
          starts: row.starts,
          steps: readSteps(row.steps).length,
          isActive: row.isActive,
        },
      },
      tx,
    );
  }

  private async saving<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException(
          "Other steps start by themselves for new leads here: switch them off first",
        );
      throw error;
    }
  }

  // ---------- Settings ----------

  async settings(
    actor: StaffContext,
    branchId: string,
  ): Promise<FollowUpSettingsResponse> {
    assertBranch(actor, branchId);
    const manage = holdsAtOrganizationLevel(actor, "followup.settings.manage");
    if (!manage && !hasPermission(actor, "followup.report.view", branchId))
      assertWorksOnFollowUps(actor, branchId);
    const row = await this.prisma.followUpSettings.findUnique({
      where: { branchId },
    });
    return {
      branchId,
      graceDays: row?.graceDays ?? 0,
      goalPercent: row?.goalPercent ?? null,
      actions: { manage },
    };
  }

  async saveSettings(
    actor: StaffContext,
    dto: SaveFollowUpSettingsDto,
  ): Promise<FollowUpSettingsResponse> {
    assertBranch(actor, dto.branchId);
    const values = { graceDays: dto.graceDays, goalPercent: dto.goalPercent };
    await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.count({ where: { id: dto.branchId } });
      if (branch === 0) throw new NotFoundException("Branch not found");
      await tx.followUpSettings.upsert({
        where: { branchId: dto.branchId },
        create: {
          ...values,
          branchId: dto.branchId,
          updatedById: actor.userId,
        },
        update: { ...values, updatedById: actor.userId },
      });
      await this.audit.record(
        {
          action: "FOLLOW_UP_SETTINGS_UPDATED",
          entity: "follow_up_settings",
          entityId: dto.branchId,
          branchId: dto.branchId,
          data: values,
        },
        tx,
      );
    });
    return this.settings(actor, dto.branchId);
  }
}

/** Whoever works on the leads or on the members' follow-ups reads what helps them do it. */
export function assertWorksOnFollowUps(
  actor: StaffContext,
  branchId?: string,
): void {
  const codes = ["lead.manage", "member.followup.manage"] as const;
  const works = codes.some((code) =>
    branchId
      ? hasPermission(actor, code, branchId)
      : actor.permissions.has(code),
  );
  if (!works)
    throw new ForbiddenException("You do not work on follow-ups");
}

function templateView(row: FollowUpTemplate): FollowUpTemplateResponse {
  return {
    id: row.id,
    situation: row.situation as Situation,
    title: row.title,
    body: row.body,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function sequenceView(row: SequenceRow): FollowUpSequenceResponse {
  return {
    id: row.id,
    branchId: row.branchId,
    branchName: row.branch?.name ?? null,
    name: row.name,
    audience: row.audience === "MEMBER" ? "MEMBER" : "LEAD",
    starts: row.starts === "NEW_LEAD" ? "NEW_LEAD" : "MANUAL",
    steps: readSteps(row.steps),
    isActive: row.isActive,
    running: row._count.runs,
    updatedAt: row.updatedAt.toISOString(),
  };
}
