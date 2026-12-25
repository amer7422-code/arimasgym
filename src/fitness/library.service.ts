import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { StaffContext } from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import {
  assertReadsFitness,
  checkLines,
  dailyCaloriesOfTemplates,
  exerciseView,
  LINES,
  lineView,
  mealView,
  personNames,
  totalsOf,
  usedIds,
  type Tx,
} from "./fitness.common";
import type {
  CreateExerciseDto,
  CreateFitnessTemplateDto,
  CreateMealDto,
  ListTemplatesDto,
  UpdateExerciseDto,
  UpdateFitnessTemplateDto,
  UpdateMealDto,
} from "./fitness.dto";
import type {
  ExerciseResponse,
  FitnessTemplateResponse,
  FitnessTemplateSummary,
  MealResponse,
  PersonName,
} from "./fitness.response";
import { dailyAverage, type FitnessKind } from "./fitness.rules";

// FIT-PLANS-01: the club's exercises, meals and ready templates. One library for every branch. Nothing is deleted:
// what is switched off stays in the plans that use it and cannot be added to a new one.

const SUMMARY = {
  id: true,
  kind: true,
  name: true,
  goal: true,
  days: true,
  weeks: true,
  isActive: true,
  createdById: true,
  _count: { select: { items: true, packages: true } },
} as const;

interface SummaryRow {
  id: string;
  kind: string;
  name: string;
  goal: string | null;
  days: number;
  weeks: number | null;
  isActive: boolean;
  createdById: string;
  _count: { items: number; packages: number };
}

function summary(
  row: SummaryRow,
  createdBy: PersonName,
  dailyCalories: number | null,
): FitnessTemplateSummary {
  return {
    id: row.id,
    kind: row.kind as FitnessKind,
    name: row.name,
    goal: row.goal,
    days: row.days,
    weeks: row.weeks,
    isActive: row.isActive,
    lineCount: row._count.items,
    packageCount: row._count.packages,
    createdBy,
    dailyCalories,
  };
}

const sameName = (name: string, exceptId: string | null) => ({
  name: { equals: name, mode: "insensitive" as const },
  ...(exceptId ? { id: { not: exceptId } } : {}),
});

function assertChanges(dto: object): void {
  if (Object.values(dto).every((v) => v === undefined))
    throw new BadRequestException("Change at least one field");
}

@Injectable()
export class FitnessLibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- Exercises ----------

  async exercises(actor: StaffContext): Promise<ExerciseResponse[]> {
    assertReadsFitness(actor);
    const rows = await this.prisma.exercise.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 5000,
    });
    return rows.map(exerciseView);
  }

  createExercise(
    actor: StaffContext,
    dto: CreateExerciseDto,
  ): Promise<ExerciseResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertExerciseNameFree(tx, dto.name, null);
      const row = await tx.exercise.create({
        data: {
          name: dto.name,
          muscleGroup: dto.muscleGroup,
          equipment: dto.equipment ?? null,
          instructions: dto.instructions ?? null,
          videoUrl: dto.videoUrl ?? null,
          createdById: actor.userId,
        },
      });
      await this.audit.record(
        {
          action: "FITNESS_EXERCISE_CREATED",
          entity: "exercise",
          entityId: row.id,
          data: { name: row.name, muscleGroup: row.muscleGroup },
        },
        tx,
      );
      return exerciseView(row);
    });
  }

  updateExercise(
    id: string,
    dto: UpdateExerciseDto,
  ): Promise<ExerciseResponse> {
    assertChanges(dto);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.exercise.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Exercise not found");
      if (dto.name) await this.assertExerciseNameFree(tx, dto.name, id);
      const row = await tx.exercise.update({
        where: { id },
        data: {
          name: dto.name,
          muscleGroup: dto.muscleGroup,
          equipment: dto.equipment,
          instructions: dto.instructions,
          videoUrl: dto.videoUrl,
          isActive: dto.isActive,
        },
      });
      await this.audit.record(
        {
          action: "FITNESS_EXERCISE_UPDATED",
          entity: "exercise",
          entityId: id,
          data: {
            name: row.name,
            muscleGroup: row.muscleGroup,
            isActive: row.isActive,
          },
        },
        tx,
      );
      return exerciseView(row);
    });
  }

  // ---------- Meals ----------

  async meals(actor: StaffContext): Promise<MealResponse[]> {
    assertReadsFitness(actor);
    const rows = await this.prisma.meal.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 5000,
    });
    return rows.map(mealView);
  }

  createMeal(actor: StaffContext, dto: CreateMealDto): Promise<MealResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertMealNameFree(tx, dto.name, null);
      const row = await tx.meal.create({
        data: {
          name: dto.name,
          slot: dto.slot,
          ingredients: dto.ingredients ?? null,
          preparation: dto.preparation ?? null,
          allergens: dto.allergens ?? null,
          calories: dto.calories ?? null,
          proteinG: dto.proteinG ?? null,
          carbsG: dto.carbsG ?? null,
          fatG: dto.fatG ?? null,
          createdById: actor.userId,
        },
      });
      await this.audit.record(
        {
          action: "FITNESS_MEAL_CREATED",
          entity: "meal",
          entityId: row.id,
          data: { name: row.name, slot: row.slot },
        },
        tx,
      );
      return mealView(row);
    });
  }

  updateMeal(id: string, dto: UpdateMealDto): Promise<MealResponse> {
    assertChanges(dto);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.meal.findUnique({ where: { id } });
      if (!before) throw new NotFoundException("Meal not found");
      if (dto.name) await this.assertMealNameFree(tx, dto.name, id);
      const row = await tx.meal.update({
        where: { id },
        data: {
          name: dto.name,
          slot: dto.slot,
          ingredients: dto.ingredients,
          preparation: dto.preparation,
          allergens: dto.allergens,
          calories: dto.calories,
          proteinG: dto.proteinG,
          carbsG: dto.carbsG,
          fatG: dto.fatG,
          isActive: dto.isActive,
        },
      });
      await this.audit.record(
        {
          action: "FITNESS_MEAL_UPDATED",
          entity: "meal",
          entityId: id,
          data: { name: row.name, slot: row.slot, isActive: row.isActive },
        },
        tx,
      );
      return mealView(row);
    });
  }

  // ---------- Templates ----------

  async templates(
    actor: StaffContext,
    q: ListTemplatesDto,
  ): Promise<FitnessTemplateSummary[]> {
    assertReadsFitness(actor);
    const rows = await this.prisma.fitnessTemplate.findMany({
      where: q.kind ? { kind: q.kind } : {},
      select: SUMMARY,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 500,
    });
    const [person, daily] = await Promise.all([
      personNames(
        this.prisma,
        rows.map((r) => r.createdById),
      ),
      dailyCaloriesOfTemplates(
        this.prisma,
        rows.flatMap((r) => (r.kind === "MEAL" ? [r.id] : [])),
      ),
    ]);
    return rows.map((r) =>
      summary(r, person(r.createdById), daily.get(r.id) ?? null),
    );
  }

  async template(
    actor: StaffContext,
    id: string,
  ): Promise<FitnessTemplateResponse> {
    assertReadsFitness(actor);
    return this.readTemplate(this.prisma, id);
  }

  createTemplate(
    actor: StaffContext,
    dto: CreateFitnessTemplateDto,
  ): Promise<FitnessTemplateResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertTemplateNameFree(tx, dto.kind, dto.name, null);
      const { rows } = await checkLines(tx, dto.kind, dto.days, dto.lines);
      const row = await tx.fitnessTemplate.create({
        data: {
          kind: dto.kind,
          name: dto.name,
          goal: dto.goal ?? null,
          note: dto.note ?? null,
          days: dto.days,
          weeks: dto.weeks ?? null,
          isActive: dto.isActive ?? true,
          createdById: actor.userId,
        },
        select: { id: true },
      });
      await tx.fitnessTemplateItem.createMany({
        data: rows.map((r) => ({ templateId: row.id, ...r })),
      });
      await this.audit.record(
        {
          action: "FITNESS_TEMPLATE_CREATED",
          entity: "fitness_template",
          entityId: row.id,
          data: { name: dto.name, kind: dto.kind, lines: rows.length },
        },
        tx,
      );
      return this.readTemplate(tx, row.id);
    });
  }

  // The plans made from a template keep what they were given.
  updateTemplate(
    id: string,
    dto: UpdateFitnessTemplateDto,
  ): Promise<FitnessTemplateResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM fitness_templates WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.fitnessTemplate.findUnique({
        where: { id },
        include: { items: { select: { exerciseId: true, mealId: true } } },
      });
      if (!before) throw new NotFoundException("Template not found");
      const kind = before.kind as FitnessKind;
      await this.assertTemplateNameFree(tx, kind, dto.name, id);
      const { rows } = await checkLines(
        tx,
        kind,
        dto.days,
        dto.lines,
        usedIds(before.items),
      );
      await tx.fitnessTemplate.update({
        where: { id },
        data: {
          name: dto.name,
          goal: dto.goal ?? null,
          note: dto.note ?? null,
          days: dto.days,
          weeks: dto.weeks ?? null,
          isActive: dto.isActive,
        },
      });
      await tx.fitnessTemplateItem.deleteMany({ where: { templateId: id } });
      await tx.fitnessTemplateItem.createMany({
        data: rows.map((r) => ({ templateId: id, ...r })),
      });
      await this.audit.record(
        {
          action: "FITNESS_TEMPLATE_UPDATED",
          entity: "fitness_template",
          entityId: id,
          data: {
            name: dto.name,
            kind,
            lines: rows.length,
            isActive: dto.isActive ?? before.isActive,
          },
        },
        tx,
      );
      return this.readTemplate(tx, id);
    });
  }

  private async readTemplate(
    db: Tx | PrismaService,
    id: string,
  ): Promise<FitnessTemplateResponse> {
    const row = await db.fitnessTemplate.findUnique({
      where: { id },
      include: {
        items: LINES,
        _count: { select: { items: true, packages: true } },
      },
    });
    if (!row) throw new NotFoundException("Template not found");
    const totals = totalsOf(row.items);
    const person = await personNames(db, [row.createdById]);
    return {
      ...summary(row, person(row.createdById), dailyAverage(totals)),
      note: row.note,
      lines: row.items.map(lineView),
      totals,
    };
  }

  private async assertExerciseNameFree(
    tx: Tx,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const same = await tx.exercise.findFirst({
      where: sameName(name, exceptId),
      select: { id: true },
    });
    if (same) throw new ConflictException("An exercise already has this name");
  }

  private async assertMealNameFree(
    tx: Tx,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const same = await tx.meal.findFirst({
      where: sameName(name, exceptId),
      select: { id: true },
    });
    if (same) throw new ConflictException("A meal already has this name");
  }

  private async assertTemplateNameFree(
    tx: Tx,
    kind: FitnessKind,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const same = await tx.fitnessTemplate.findFirst({
      where: { kind, ...sameName(name, exceptId) },
      select: { id: true },
    });
    if (same) throw new ConflictException("A template already has this name");
  }
}
