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
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { Idempotent } from "../common/idempotency";
import { TaskFiguresService } from "./task-figures.service";
import {
  AssignTaskDto,
  CreateTaskDto,
  ListTasksDto,
  TaskBranchDto,
  TaskNoteDto,
  TaskStatusDto,
  TickStepDto,
  UpdateTaskDto,
} from "./tasks.dto";
import type {
  TaskFiguresResponse,
  TaskPageResponse,
  TaskResponse,
  TaskStaffMember,
} from "./tasks.response";
import { TasksService } from "./tasks.service";

// TASKS-01. Who may do what with a task depends on the task itself: who wrote it and who has it. One permission on a
// route cannot say that, so those routes ask for a staff account and TasksService decides. They hold no screen of their
// own, so a staff app can use them as they are.
@Controller("tasks")
export class TasksController {
  constructor(
    private readonly tasks: TasksService,
    private readonly counts: TaskFiguresService,
  ) {}

  @Get()
  list(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ListTasksDto,
  ): Promise<TaskPageResponse> {
    return this.tasks.list(actor, q);
  }

  // Before :id, so the words are not read as an id.
  @Get("figures")
  figures(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TaskBranchDto,
  ): Promise<TaskFiguresResponse> {
    return this.counts.figures(actor, q.branchId);
  }

  @Get("staff")
  staff(
    @CurrentStaff() actor: StaffContext,
    @Query() q: TaskBranchDto,
  ): Promise<TaskStaffMember[]> {
    return this.tasks.staff(actor, q.branchId);
  }

  @Get(":id")
  get(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<TaskResponse> {
    return this.tasks.get(actor, id);
  }

  @Post()
  @Idempotent()
  @RequirePermission("task.create", { scope: "branch" })
  create(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskResponse> {
    return this.tasks.create(actor, dto);
  }

  @Patch(":id")
  update(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskResponse> {
    return this.tasks.update(actor, id, dto);
  }

  @Post(":id/assign")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("task.manage", { scope: "branch" })
  assign(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AssignTaskDto,
  ): Promise<TaskResponse> {
    return this.tasks.assign(actor, id, dto);
  }

  @Post(":id/notes")
  @Idempotent()
  note(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: TaskNoteDto,
  ): Promise<TaskResponse> {
    return this.tasks.note(actor, id, dto);
  }

  @Post(":id/status")
  @HttpCode(HttpStatus.OK)
  setStatus(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: TaskStatusDto,
  ): Promise<TaskResponse> {
    return this.tasks.setStatus(actor, id, dto);
  }

  @Post(":id/steps/:stepId")
  @HttpCode(HttpStatus.OK)
  tick(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("stepId", ParseUUIDPipe) stepId: string,
    @Body() dto: TickStepDto,
  ): Promise<TaskResponse> {
    return this.tasks.tick(actor, id, stepId, dto);
  }
}
