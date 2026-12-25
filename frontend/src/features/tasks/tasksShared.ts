import { ApiError, apiRequest } from "../../api/client";
import { formatDate, formatNumber } from "../../shared/formatters";
import type { StatusBadgeProps } from "../../shared/ui/Controls";
import { addDaysIso } from "../hr/hrShared";
import { csvText } from "../hr/staffScreensShared";

// TASKS-01: the shapes of the /tasks routes, with the words the team tasks screens share. Shapes follow
// docs/openapi.json.

export type Priority = "NORMAL" | "URGENT";
export type Status = "TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type Repeat = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";
export type Person = { id: string; name: string | null };
export type StaffChoice = { id: string; name: string };
export type TaskPage = {
  items: TaskRow[];
  total: number;
  page: number;
  pageSize: number;
};

export type TaskRow = {
  id: string;
  taskNo: number;
  branchId: string;
  branchName: string;
  title: string;
  details: string | null;
  priority: Priority;
  status: Status;
  assignedTo: Person | null;
  dueOn: string | null;
  overdue: boolean;
  repeat: Repeat;
  steps: { total: number; done: number };
  member: { id: string; memberNo: number; fullName: string } | null;
  feedback: { id: string; feedbackNo: number } | null;
  createdBy: Person;
  createdAt: string;
  closedAt: string | null;
  canWork: boolean;
};
export type TaskStep = {
  id: string;
  title: string;
  doneAt: string | null;
  doneBy: Person | null;
};
export type TaskEvent = {
  id: string;
  type: "CREATED" | "EDITED" | "NOTE" | "STATUS" | "ASSIGNED";
  body: string | null;
  status: Status | null;
  person: Person | null;
  author: Person | null;
  createdAt: string;
};
export type Task = TaskRow & {
  stepList: TaskStep[];
  closedBy: Person | null;
  next: { id: string; taskNo: number; dueOn: string | null } | null;
  can: {
    edit: boolean;
    assign: boolean;
    work: boolean;
    cancel: boolean;
    reopen: boolean;
    note: boolean;
  };
  events: TaskEvent[];
};
export type TaskCounts = {
  open: number;
  dueToday: number;
  overdue: number;
  doneThisWeek: number;
};
export type TeamRow = Person & {
  open: number;
  overdue: number;
  done: number;
  withDay: number;
  onTime: number;
};
export type TaskFigures = {
  today: string;
  mine: TaskCounts;
  branch: (TaskCounts & { unassigned: number }) | null;
  team: TeamRow[];
};

/** Any of these opens the page; what each task shows is decided by the server. */
export const TASK_READERS = [
  "task.create",
  "task.read",
  "task.manage",
] as const;

// ---------- Words ----------

type Label = { ar: string; en: string };
type Words = Label & { tone: StatusBadgeProps["tone"] };

export const STATUSES: Record<Status, Words> = {
  TODO: { ar: "لم تبدأ", en: "Not started", tone: "info" },
  IN_PROGRESS: { ar: "قيد العمل", en: "In progress", tone: "warning" },
  DONE: { ar: "أُنجزت", en: "Done", tone: "success" },
  CANCELLED: { ar: "أُلغيت", en: "Cancelled", tone: "neutral" },
};

export const REPEATS: Record<Repeat, Label> = {
  NONE: { ar: "لا تتكرر", en: "Does not repeat" },
  DAILY: { ar: "كل يوم", en: "Every day" },
  WEEKLY: { ar: "كل أسبوع", en: "Every week" },
  MONTHLY: { ar: "كل شهر", en: "Every month" },
};
export const REPEAT_KEYS = Object.keys(REPEATS) as Repeat[];

export const say = (words: Label, isArabic: boolean): string =>
  isArabic ? words.ar : words.en;

const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");
export const numberText = (
  value: number,
  isArabic: boolean,
  options?: Intl.NumberFormatOptions,
): string => formatNumber(value, localeOf(isArabic), options);

/** A calendar day, the same in every time zone. */
export function dayText(day: string | null, isArabic: boolean): string {
  if (!day) return "—";
  return formatDate(`${day}T00:00:00Z`, localeOf(isArabic), {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function momentText(at: string, isArabic: boolean): string {
  return formatDate(at, localeOf(isArabic), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** When a task is due, said the way a person says it. */
export function dueText(
  row: Pick<TaskRow, "dueOn" | "overdue">,
  today: string,
  isArabic: boolean,
): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  if (!row.dueOn) return p("بلا موعد", "No day");
  if (row.overdue)
    return p(
      `كان موعدها ${dayText(row.dueOn, true)}`,
      `Was due ${dayText(row.dueOn, false)}`,
    );
  if (row.dueOn === today) return p("اليوم", "Today");
  if (row.dueOn === addDaysIso(today, 1)) return p("غداً", "Tomorrow");
  return dayText(row.dueOn, isArabic);
}

// ---------- The list in groups by day ----------

export type DayGroup = "overdue" | "today" | "week" | "later" | "none";
export const GROUPS: Record<DayGroup, Label> = {
  overdue: { ar: "تأخرت", en: "Overdue" },
  today: { ar: "اليوم", en: "Today" },
  week: { ar: "الأيام السبعة القادمة", en: "Next seven days" },
  later: { ar: "لاحقاً", en: "Later" },
  none: { ar: "بلا موعد", en: "No day" },
};

function groupOf(row: TaskRow, today: string): DayGroup {
  if (!row.dueOn) return "none";
  if (row.overdue) return "overdue";
  if (row.dueOn <= today) return "today";
  return row.dueOn <= addDaysIso(today, 7) ? "week" : "later";
}

/** Rows under the heading of their days, in the order the server sent them. */
export function byDay(
  rows: readonly TaskRow[],
  today: string,
): { group: DayGroup; rows: TaskRow[] }[] {
  return (Object.keys(GROUPS) as DayGroup[])
    .map((group) => ({
      group,
      rows: rows.filter((row) => groupOf(row, today) === group),
    }))
    .filter((one) => one.rows.length > 0);
}

// ---------- History ----------

const CHANGED: Record<string, Label> = {
  title: { ar: "العنوان", en: "title" },
  details: { ar: "التفاصيل", en: "details" },
  priority: { ar: "الأولوية", en: "priority" },
  dueOn: { ar: "الموعد", en: "day" },
  repeat: { ar: "التكرار", en: "repeating" },
  steps: { ar: "الخطوات", en: "steps" },
};

/** One line of the timeline, without who did it and when. */
export function eventText(event: TaskEvent, isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  switch (event.type) {
    case "CREATED":
      return event.author
        ? p("كُتبت", "Written")
        : p("كُتبت من تكرار المهمة السابقة", "Written by the repeating task");
    case "NOTE":
      return p("تعليق", "Note");
    case "EDITED": {
      const names = (event.body ?? "")
        .split(",")
        .flatMap((key) => {
          const label = CHANGED[key];
          return label ? [say(label, isArabic)] : [];
        })
        .join(isArabic ? "، " : ", ");
      return p(`تعديل: ${names}`, `Changed: ${names}`);
    }
    case "ASSIGNED":
      return event.person
        ? p(
            `أُسندت إلى ${event.person.name ?? "موظف"}`,
            `Given to ${event.person.name ?? "a staff member"}`,
          )
        : p("تُركت لمن يأخذها", "Left to whoever takes it");
    case "STATUS":
      return event.status ? say(STATUSES[event.status], isArabic) : "";
  }
}

export function tasksCsv(rows: readonly TaskRow[], isArabic: boolean): string {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return csvText(
    [
      p("الرقم", "Number"),
      p("المهمة", "Task"),
      p("التفاصيل", "Details"),
      p("الموظف", "Staff member"),
      p("الموعد", "Due on"),
      p("الأولوية", "Priority"),
      p("الحالة", "Status"),
      p("التكرار", "Repeats"),
      p("الخطوات", "Steps"),
      p("العضو", "Member"),
      p("كتبها", "Written by"),
      p("كُتبت في", "Written on"),
      p("أُغلقت في", "Closed on"),
    ],
    rows.map((row) => [
      row.taskNo,
      row.title,
      row.details ?? "",
      row.assignedTo?.name ?? "",
      row.dueOn ?? "",
      row.priority === "URGENT" ? p("عاجلة", "Urgent") : p("عادية", "Normal"),
      say(STATUSES[row.status], isArabic),
      say(REPEATS[row.repeat], isArabic),
      row.steps.total > 0 ? `${row.steps.done} / ${row.steps.total}` : "",
      row.member?.fullName ?? "",
      row.createdBy.name ?? "",
      momentText(row.createdAt, false),
      row.closedAt ? momentText(row.closedAt, false) : "",
    ]),
  );
}

// ---------- Steps shared by the list and the task ----------

export const setStatus = (
  id: string,
  status: Exclude<Status, "TODO">,
  note: string | null = null,
): Promise<Task> =>
  apiRequest<Task>(`/tasks/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: { status, note },
  });

/** What to ask before finishing a task that still has steps, or null when none is left. */
export function stepsLeft(
  row: Pick<TaskRow, "steps">,
  isArabic: boolean,
): { title: string; message: string; confirmLabel: string } | null {
  const left = row.steps.total - row.steps.done;
  if (left <= 0) return null;
  const count = numberText(left, isArabic);
  return isArabic
    ? {
        title: "إنهاء المهمة قبل خطواتها؟",
        message:
          left === 1
            ? "بقيت خطوة واحدة لم تُعلَّم."
            : left === 2
              ? "بقيت خطوتان لم تُعلَّما."
              : `بقيت ${count} من الخطوات لم تُعلَّم.`,
        confirmLabel: "إنهاء المهمة",
      }
    : {
        title: "Finish the task before its steps?",
        message:
          left === 1
            ? "One step is not ticked."
            : `${count} steps are not ticked.`,
        confirmLabel: "Finish the task",
      };
}

/** What the person reads after finishing: a repeating task says when it comes back. */
export function doneText(task: Task, isArabic: boolean): string {
  const day = task.next?.dueOn;
  if (!day) return isArabic ? "أُنجزت المهمة." : "Task done.";
  return isArabic
    ? `أُنجزت، وتعود في ${dayText(day, true)}.`
    : `Done. It comes back on ${dayText(day, false)}.`;
}

// ---------- Refusals ----------

// The refusals a person can meet in daily work, in Arabic. Anything else shows as the server wrote it.
const REFUSALS: [start: string, ar: string][] = [
  ["Task not found", "لم تعد هذه المهمة متاحة لك."],
  ["Step not found", "تغيّرت خطوات المهمة. افتحها من جديد."],
  ["A step is not part", "تغيّرت خطوات المهمة. افتحها من جديد."],
  ["A step has no words", "اكتب الخطوة أو احذفها."],
  ["Write the details", "اكتب تفاصيل المهمة."],
  ["Choose who does", "اختر من ينفذ المهمة."],
  ["Write the day to finish", "اختر موعد المهمة."],
  ["The task's day has passed", "الموعد مضى."],
  ["A repeating task needs", "المهمة المتكررة تحتاج موعدها الأول."],
  ["Giving a task to another", "الإسناد إلى موظف آخر يحتاج صلاحية الإدارة."],
  ["A task can only be given", "لا يمكن إسناد المهمة إلى هذا الموظف."],
  ["The staff member a case is about", "الموظف المعني بالشكوى لا تُسند إليه."],
  ["Complaint or suggestion not found", "لم تعد هذه الملاحظة متاحة لك."],
  ["The task already has", "تغيّرت حالتها قبل قليل."],
  ["Reopen the task", "أعد فتح المهمة أولاً."],
  ["Write why the task", "اكتب سبب الإلغاء."],
  ["Finish the steps", "أكمل خطوات المهمة أولاً."],
  ["This task is not yours", "هذه الخطوة ليست في صلاحياتك."],
  ["Member not found", "لم نجد هذا العضو في فروعك."],
];

export function taskError(
  reason: unknown,
  isArabic: boolean,
  fallback: string,
): string {
  if (!(reason instanceof ApiError || reason instanceof Error)) return fallback;
  const known = REFUSALS.find(([start]) => reason.message.startsWith(start));
  return known && isArabic ? known[1] : reason.message;
}

// ---------- From another page to this one ----------

export type TaskAbout = {
  member?: { id: string; fullName: string };
  feedback?: { id: string; feedbackNo: number };
};
export type TasksVisit = { open: string } | { add: TaskAbout };
let visit: TasksVisit | null = null;

/** Opens the page on one task, or on a new one, about a member or a complaint when given. */
export function goToTasks(where: TasksVisit): void {
  visit = where;
  window.location.hash = "#/hr/tasks";
}

/** Taken once, so the next time the page opens it starts at the list. */
export function takeTasksVisit(): TasksVisit | null {
  const taken = visit;
  visit = null;
  return taken;
}
