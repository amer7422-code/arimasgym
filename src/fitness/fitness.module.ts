import { Module } from "@nestjs/common";
import {
  ExercisesController,
  FitnessPlansController,
  FitnessTemplatesController,
  MealsController,
  MemberAppFitnessController,
  MemberFitnessPlansController,
  PackageTemplatesController,
} from "./fitness.controller";
import { FitnessLibraryService } from "./library.service";
import { PackageTemplatesService } from "./package-templates.service";
import { FitnessPlansService } from "./plans.service";

// FIT-PLANS-01: the workout and meal library, the ready templates, the members' plans and the templates of a package.
// This module owns those tables; the sale of a package gives its templates through assignPackageTemplates
// (package-templates.ts) inside the sale's transaction.
@Module({
  controllers: [
    ExercisesController,
    MealsController,
    FitnessTemplatesController,
    FitnessPlansController,
    MemberFitnessPlansController,
    PackageTemplatesController,
    MemberAppFitnessController,
  ],
  providers: [
    FitnessLibraryService,
    FitnessPlansService,
    PackageTemplatesService,
  ],
})
export class FitnessModule {}
