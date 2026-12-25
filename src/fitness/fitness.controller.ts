import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import {
  CurrentMemberId,
  CurrentStaff,
  MemberRoute,
  RequirePermission,
} from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import {
  CreateExerciseDto,
  CreateFitnessPlanDto,
  CreateFitnessTemplateDto,
  CreateMealDto,
  FitnessPlanFiguresDto,
  ImportFitnessLibraryDto,
  ListFitnessPlansDto,
  ListTemplatesDto,
  MembersWithoutPlanDto,
  SetPackageTemplatesDto,
  UpdateExerciseDto,
  UpdateFitnessPlanDto,
  UpdateFitnessTemplateDto,
  UpdateMealDto,
} from "./fitness.dto";
import type {
  ExerciseResponse,
  FitnessPlanFiguresResponse,
  FitnessPlanPageResponse,
  FitnessPlanResponse,
  FitnessTemplateResponse,
  FitnessTemplateSummary,
  ImportFitnessLibraryResponse,
  MealResponse,
  MemberAppFitnessPlan,
  MemberFitnessPlansResponse,
  MembersWithoutPlanPageResponse,
  PackageFitnessTemplatesResponse,
} from "./fitness.response";
import { LibraryImportService } from "./library-import.service";
import { FitnessLibraryService } from "./library.service";
import { PackageTemplatesService } from "./package-templates.service";
import { PlanFiguresService } from "./plan-figures.service";
import { FitnessPlansService } from "./plans.service";

// FIT-PLANS-01. The library and the templates are read by anybody who works with plans; the services check that. A
// member's plans are open to the branch's readers and managers and to the member's own trainer, which one permission on
// the route cannot say, so those routes ask for a staff account and FitnessPlansService decides. They hold no screen of
// their own, so a staff app can use them as they are.
@Controller("fitness/exercises")
export class ExercisesController {
  constructor(private readonly library: FitnessLibraryService) {}

  @Get()
  list(@CurrentStaff() actor: StaffContext): Promise<ExerciseResponse[]> {
    return this.library.exercises(actor);
  }

  @Post()
  @Idempotent()
  @RequirePermission("fitness.library.manage", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateExerciseDto,
  ): Promise<ExerciseResponse> {
    return this.library.createExercise(actor, dto);
  }

  @Patch(":id")
  @RequirePermission("fitness.library.manage", { scope: "branch" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateExerciseDto,
  ): Promise<ExerciseResponse> {
    return this.library.updateExercise(id, dto);
  }
}

@Controller("fitness/meals")
export class MealsController {
  constructor(private readonly library: FitnessLibraryService) {}

  @Get()
  list(@CurrentStaff() actor: StaffContext): Promise<MealResponse[]> {
    return this.library.meals(actor);
  }

  @Post()
  @Idempotent()
  @RequirePermission("fitness.library.manage", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateMealDto,
  ): Promise<MealResponse> {
    return this.library.createMeal(actor, dto);
  }

  @Patch(":id")
  @RequirePermission("fitness.library.manage", { scope: "branch" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateMealDto,
  ): Promise<MealResponse> {
    return this.library.updateMeal(id, dto);
  }
}

// FIT-PLANS-02: exercises or meals from a CSV file; needs the import permission as well, like every other import.
@Controller("fitness/library")
export class FitnessLibraryImportController {
  constructor(private readonly files: LibraryImportService) {}

  @Post("import")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("fitness.library.manage", "import.run", {
    scope: "branch",
  })
  importLibrary(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: ImportFitnessLibraryDto,
  ): Promise<ImportFitnessLibraryResponse> {
    return this.files.importLibrary(actor, dto);
  }
}

@Controller("fitness/templates")
export class FitnessTemplatesController {
  constructor(private readonly library: FitnessLibraryService) {}

  @Get()
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListTemplatesDto,
  ): Promise<FitnessTemplateSummary[]> {
    return this.library.templates(actor, q);
  }

  @Get(":id")
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<FitnessTemplateResponse> {
    return this.library.template(actor, id);
  }

  @Post()
  @Idempotent()
  @RequirePermission("fitness.library.manage", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateFitnessTemplateDto,
  ): Promise<FitnessTemplateResponse> {
    return this.library.createTemplate(actor, dto);
  }

  @Put(":id")
  @RequirePermission("fitness.library.manage", { scope: "branch" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateFitnessTemplateDto,
  ): Promise<FitnessTemplateResponse> {
    return this.library.updateTemplate(id, dto);
  }
}

@Controller("fitness/plans")
export class FitnessPlansController {
  constructor(
    private readonly plans: FitnessPlansService,
    private readonly planFigures: PlanFiguresService,
  ) {}

  @Get()
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListFitnessPlansDto,
  ): Promise<FitnessPlanPageResponse> {
    return this.plans.list(actor, q);
  }

  // Before :id, so the word is not read as an id.
  @Get("members-without")
  without(
    @CurrentStaff() actor: StaffContext,
    @Query() q: MembersWithoutPlanDto,
  ): Promise<MembersWithoutPlanPageResponse> {
    return this.plans.without(actor, q);
  }

  // FIT-PLANS-02.
  @Get("figures")
  figures(
    @CurrentStaff() actor: StaffContext,
    @Query() q: FitnessPlanFiguresDto,
  ): Promise<FitnessPlanFiguresResponse> {
    return this.planFigures.figures(actor, q);
  }

  @Get(":id")
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<FitnessPlanResponse> {
    return this.plans.get(actor, id);
  }

  @Post()
  @Idempotent()
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateFitnessPlanDto,
  ): Promise<FitnessPlanResponse> {
    return this.plans.create(actor, dto);
  }

  @Put(":id")
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateFitnessPlanDto,
  ): Promise<FitnessPlanResponse> {
    return this.plans.update(actor, id, dto);
  }

  @Post(":id/end")
  @HttpCode(HttpStatus.OK)
  end(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<FitnessPlanResponse> {
    return this.plans.end(actor, id);
  }
}

@Controller("members")
export class MemberFitnessPlansController {
  constructor(private readonly plans: FitnessPlansService) {}

  @Get(":id/fitness-plans")
  list(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<MemberFitnessPlansResponse> {
    return this.plans.forMember(actor, id);
  }
}

@Controller("plans")
export class PackageTemplatesController {
  constructor(private readonly templates: PackageTemplatesService) {}

  // Shown wherever the package is (any staff account, like the package list).
  @Get(":id/fitness-templates")
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PackageFitnessTemplatesResponse> {
    return this.templates.get(actor, id);
  }

  @Put(":id/fitness-templates")
  @RequirePermission("plan.manage", { scope: "mixed" })
  set(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SetPackageTemplatesDto,
  ): Promise<PackageFitnessTemplatesResponse> {
    return this.templates.set(actor, id, dto);
  }
}

@Controller("member")
@MemberRoute()
export class MemberAppFitnessController {
  constructor(private readonly plans: FitnessPlansService) {}

  @Get("fitness-plans")
  list(@CurrentMemberId() memberId: string): Promise<MemberAppFitnessPlan[]> {
    return this.plans.forMemberApp(memberId);
  }
}
