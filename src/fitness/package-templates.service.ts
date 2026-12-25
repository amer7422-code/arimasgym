import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import {
  assertBranch,
  canAccessBranch,
  type StaffContext,
} from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import type { SetPackageTemplatesDto } from "./fitness.dto";
import type {
  PackageFitnessTemplatesResponse,
  PackageTemplateChoice,
} from "./fitness.response";

const CHOICE = {
  select: { id: true, name: true, days: true, weeks: true, isActive: true },
} as const;

// FIT-PLANS-01: which workout and meal template come with a package.
@Injectable()
export class PackageTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(
    actor: StaffContext,
    planId: string,
  ): Promise<PackageFitnessTemplatesResponse> {
    const [plan, settings] = await Promise.all([
      this.prisma.plan.findUnique({
        where: { id: planId },
        select: {
          branchId: true,
          fitnessTemplates: { select: { kind: true, template: CHOICE } },
        },
      }),
      this.prisma.subscriptionSettings.findUnique({
        where: { id: 1 },
        select: { assignPlanTemplates: true },
      }),
    ]);
    if (
      !plan ||
      (plan.branchId !== null && !canAccessBranch(actor, plan.branchId))
    )
      throw new NotFoundException("Plan not found");
    const of = (kind: string): PackageTemplateChoice | null =>
      plan.fitnessTemplates.find((t) => t.kind === kind)?.template ?? null;
    return {
      planId,
      assignOnSale: settings?.assignPlanTemplates ?? false,
      workout: of("WORKOUT"),
      meal: of("MEAL"),
    };
  }

  // The same rules as editing the package: an owner for a package of every branch, otherwise plan.manage at its branch.
  // Subscriptions already sold keep the plans they were given.
  async set(
    actor: StaffContext,
    planId: string,
    dto: SetPackageTemplatesDto,
  ): Promise<PackageFitnessTemplatesResponse> {
    const wanted = [
      { kind: "WORKOUT", templateId: dto.workoutTemplateId ?? null },
      { kind: "MEAL", templateId: dto.mealTemplateId ?? null },
    ].flatMap(({ kind, templateId }) =>
      templateId ? [{ kind, templateId }] : [],
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM plans WHERE id = ${planId}::uuid FOR UPDATE`;
      const plan = await tx.plan.findUnique({
        where: { id: planId },
        select: {
          branchId: true,
          archivedAt: true,
          fitnessTemplates: { select: { kind: true, templateId: true } },
        },
      });
      if (!plan) throw new NotFoundException("Plan not found");
      if (!actor.roles.includes("OWNER")) {
        if (plan.branchId === null)
          throw new ForbiddenException(
            "Only an owner can manage organization-wide plans",
          );
        assertBranch(actor, plan.branchId);
      }
      if (plan.archivedAt)
        throw new ConflictException(
          "Restore the archived package before editing it",
        );
      const templates = await tx.fitnessTemplate.findMany({
        where: { id: { in: wanted.map((w) => w.templateId) } },
        select: { id: true, kind: true, name: true, isActive: true },
      });
      for (const { kind, templateId } of wanted) {
        const template = templates.find((t) => t.id === templateId);
        if (!template || template.kind !== kind)
          throw new BadRequestException("Unknown template");
        const kept = plan.fitnessTemplates.some(
          (t) => t.templateId === templateId,
        );
        if (!template.isActive && !kept)
          throw new BadRequestException(`${template.name} is turned off`);
      }
      await tx.packageFitnessTemplate.deleteMany({ where: { planId } });
      if (wanted.length > 0)
        await tx.packageFitnessTemplate.createMany({
          data: wanted.map((w) => ({ planId, ...w })),
        });
      await this.audit.record(
        {
          action: "PLAN_FITNESS_TEMPLATES_SET",
          entity: "plan",
          entityId: planId,
          branchId: plan.branchId,
          data: { before: plan.fitnessTemplates, after: wanted },
        },
        tx,
      );
    });
    return this.get(actor, planId);
  }
}
