import type { PageResult } from "../common/pagination";
import type {
  TaskEventType,
  TaskPriority,
  TaskRepeat,
  TaskRights,
  TaskStatus,
} from "./tasks.rules";

// TASKS-01.
export interface TaskPerson {
  id: string;
  name: string | null;
}

export interface TaskSummary {
  id: string;
  taskNo: number;
  branchId: string;
  branchName: string;
  title: string;
  details: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  // Null: whoever takes it.
  assignedTo: TaskPerson | null;
  dueOn: string | null;
  overdue: boolean;
  repeat: TaskRepeat;
  steps: { total: number; done: number };
  member: { id: string; memberNo: number; fullName: string } | null;
  // Null also when the reader may not see that complaint or suggestion.
  feedback: { id: string; feedbackNo: number } | null;
  createdBy: TaskPerson;
  createdAt: string;
  closedAt: string | null;
  // The caller may start and finish it now.
  canWork: boolean;
}
export type TaskPageResponse = PageResult<TaskSummary>;

export interface TaskStepResponse {
  id: string;
  title: string;
  doneAt: string | null;
  doneBy: TaskPerson | null;
}

export interface TaskEventResponse {
  id: string;
  type: TaskEventType;
  // NOTE and STATUS: the words written with it. EDITED: the changed fields, separated by commas.
  body: string | null;
  // STATUS: what it became.
  status: TaskStatus | null;
  // ASSIGNED: who got it; null when it was left to the team.
  person: TaskPerson | null;
  // Null when a repeating task wrote it by itself.
  author: TaskPerson | null;
  createdAt: string;
}

export interface TaskResponse extends TaskSummary {
  stepList: TaskStepResponse[];
  closedBy: TaskPerson | null;
  // The repeated task that follows this one, once it is finished.
  next: { id: string; taskNo: number; dueOn: string | null } | null;
  // What the caller may do with it now.
  can: Omit<TaskRights, "see">;
  events: TaskEventResponse[];
}

export interface TaskStaffMember {
  id: string;
  name: string;
}

export interface TaskCounts {
  open: number;
  dueToday: number;
  overdue: number;
  // Finished in the last seven days, today included.
  doneThisWeek: number;
}

export interface TaskFiguresResponse {
  today: string;
  mine: TaskCounts;
  // The branch's own, for whoever sees all its tasks.
  branch: (TaskCounts & { unassigned: number }) | null;
  // The last 30 days for finished ones, and what is open now; empty for whoever does not see the branch's tasks.
  team: {
    id: string;
    name: string | null;
    open: number;
    overdue: number;
    done: number;
    // Of the finished ones that had a day, and how many were finished by it.
    withDay: number;
    onTime: number;
  }[];
}
