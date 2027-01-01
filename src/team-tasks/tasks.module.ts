import { Module } from "@nestjs/common";
import { TaskFiguresService } from "./task-figures.service";
import { TasksController } from "./tasks.controller";
import { TasksService } from "./tasks.service";

// TASKS-01: team tasks. This module owns staff_tasks, staff_task_steps and staff_task_events.
@Module({
  controllers: [TasksController],
  providers: [TasksService, TaskFiguresService],
})
export class TasksModule {}
