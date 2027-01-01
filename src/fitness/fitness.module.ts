import { Module } from "@nestjs/common";
import {
  ExercisesController,
  FitnessLibraryImportController,
  FitnessPlansController,
  FitnessTemplatesController,
  MealsController,
  MemberAppFitnessController,
  MemberFitnessPlansController,
  PackageTemplatesController,
} from "./fitness.controller";
import { LibraryImportService } from "./library-import.service";
import { FitnessLibraryService } from "./library.service";
import { PackageTemplatesService } from "./package-templates.service";
import { PlanFiguresService } from "./plan-figures.service";
import { FitnessPlansService } from "./plans.service";

// FIT-PLANS-01: the workout and meal library, the ready templates, the members' plans and the templates of a package.
// This module owns those tables; the sale of a package gives its templates through assignPackageTemplates
// (package-templates.ts) inside the sale's transaction.
@Module({
  controllers: [
    ExercisesController,
    MealsController,
    FitnessLibraryImportController,
    FitnessTemplatesController,
    FitnessPlansController,
    MemberFitnessPlansController,
    PackageTemplatesController,
    MemberAppFitnessController,
  ],
  providers: [
    FitnessLibraryService,
    LibraryImportService,
    FitnessPlansService,
    PlanFiguresService,
    PackageTemplatesService,
  ],
})
export class FitnessModule {}
