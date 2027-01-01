import { Module } from "@nestjs/common";
import { EmployeesModule } from "../employees.module";
import { AnnouncementsService } from "./announcements.service";
import { HiringService } from "./hiring.service";
import { MyRecordsService } from "./my-records.service";
import {
  AnnouncementsController,
  DocumentTypesController,
  JobApplicantsController,
  JobOpeningsController,
  MyRecordsController,
  StaffDocumentsController,
  TrainingController,
  TrainingCoursesController,
  WarningsController,
} from "./people.controller";
import { StaffDocumentsService } from "./staff-documents.service";
import { TrainingService } from "./training.service";
import { WarningsService } from "./warnings.service";

// HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements. Employee files are written only through
// EmployeesModule.
@Module({
  imports: [EmployeesModule],
  controllers: [
    JobOpeningsController,
    JobApplicantsController,
    DocumentTypesController,
    StaffDocumentsController,
    WarningsController,
    TrainingCoursesController,
    TrainingController,
    AnnouncementsController,
    MyRecordsController,
  ],
  providers: [
    HiringService,
    StaffDocumentsService,
    WarningsService,
    TrainingService,
    AnnouncementsService,
    MyRecordsService,
  ],
  exports: [StaffDocumentsService, WarningsService, TrainingService],
})
export class PeopleModule {}
