// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Init = { method?: string; body?: unknown };
const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
  askText: vi.fn(),
  notify: vi.fn(),
  can: vi.fn(),
  hidden: { list: "" },
}));

vi.mock("../../api/client", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    branchId: "b1",
    branches: [{ id: "b1", name: "الفرع الرئيسي" }],
    hasPermission: mocks.can,
    user: { id: "u1" },
  }),
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldShown: (_layout: unknown, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldRequired: () => false,
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import { addDaysIso, isoDay } from "../hr/hrShared";
import LinkedTasks from "./LinkedTasks";
import TasksPage from "./TasksPage";
import {
  byDay,
  dueText,
  eventText,
  goToTasks,
  stepsLeft,
  takeTasksVisit,
  taskError,
  tasksCsv,
  type Task,
  type TaskFigures,
  type TaskRow,
} from "./tasksShared";

const today = isoDay(new Date());
const row: TaskRow = {
  id: "t1",
  taskNo: 12,
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  title: "ترتيب المخزن",
  details: null,
  priority: "URGENT",
  status: "TODO",
  assignedTo: { id: "u3", name: "خالد" },
  dueOn: today,
  overdue: false,
  repeat: "DAILY",
  steps: { total: 2, done: 1 },
  member: { id: "m1", memberNo: 7, fullName: "منى" },
  feedback: null,
  createdBy: { id: "u1", name: "سارة" },
  createdAt: "2026-12-20T08:00:00.000Z",
  closedAt: null,
  canWork: true,
};
const free: TaskRow = {
  ...row,
  id: "t2",
  taskNo: 13,
  title: "الاتصال بالمورد",
  priority: "NORMAL",
  assignedTo: null,
  dueOn: null,
  repeat: "NONE",
  steps: { total: 0, done: 0 },
  member: null,
};
const task: Task = {
  ...row,
  stepList: [
    {
      id: "s1",
      title: "عد القطع",
      doneAt: "2026-12-21T08:00:00.000Z",
      doneBy: { id: "u3", name: "خالد" },
    },
    { id: "s2", title: "كتابة الناقص", doneAt: null, doneBy: null },
  ],
  closedBy: null,
  next: null,
  can: {
    edit: true,
    assign: true,
    work: true,
    cancel: true,
    reopen: false,
    note: true,
  },
  events: [
    {
      id: "e1",
      type: "CREATED",
      body: null,
      status: null,
      person: null,
      author: { id: "u1", name: "سارة" },
      createdAt: "2026-12-20T08:00:00.000Z",
    },
  ],
};
const figures: TaskFigures = {
  today,
  mine: { open: 1, dueToday: 1, overdue: 0, doneThisWeek: 2 },
  branch: { open: 5, dueToday: 1, overdue: 2, doneThisWeek: 4, unassigned: 1 },
  team: [
    {
      id: "u3",
      name: "خالد",
      open: 3,
      overdue: 1,
      done: 6,
      withDay: 4,
      onTime: 3,
    },
    {
      id: "u4",
      name: "هدى",
      open: 0,
      overdue: 0,
      done: 0,
      withDay: 0,
      onTime: 0,
    },
  ],
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let answer: Task = task;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  window.location.hash = "";
  mocks.hidden.list = "";
  answer = task;
  for (const mock of [
    mocks.apiRequest,
    mocks.askConfirm,
    mocks.askText,
    mocks.notify,
    mocks.can,
  ])
    mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method) return answer;
    if (path.startsWith("/tasks/staff"))
      return [
        { id: "u1", name: "سارة" },
        { id: "u3", name: "خالد" },
      ];
    if (path.startsWith("/tasks/figures")) return figures;
    if (path.startsWith("/tasks?"))
      return { items: [row, free], total: 2, page: 1, pageSize: 20 };
    if (path === "/tasks/t1") return answer;
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  takeTasksVisit();
});

const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
const labelled = <T extends HTMLElement>(label: string) =>
  document.querySelector(`[aria-label="${label}"]`) as T;
const named = <T extends HTMLElement>(name: string) =>
  document.querySelector(`[name="${name}"]`) as T;
type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
async function fill(element: Box, value: string) {
  const select = element instanceof HTMLSelectElement;
  const proto = Object.getPrototypeOf(element) as object;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
    element.dispatchEvent(
      new Event(select ? "change" : "input", { bubbles: true }),
    );
  });
}
const sent = (method: string) =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method === method)
    .map(([path, init]) => [path, (init as Init).body]);
const lists = () =>
  mocks.apiRequest.mock.calls
    .map(([path]) => String(path))
    .filter((path) => path.startsWith("/tasks?"));
const click = (target: HTMLElement) => act(async () => target.click());
const page = () => document.body.textContent ?? "";

async function mount(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
}

describe("TASKS-01: the team tasks page", () => {
  it("opens on one's own tasks for whoever does not see the branch's list", async () => {
    mocks.can.mockImplementation(
      (permission: string) => permission === "task.create",
    );
    await mount(<TasksPage isArabic />);
    expect(lists().at(-1)).toContain("view=mine");
    expect(page()).toContain("ترتيب المخزن");
    expect(button("الفريق")).toBeUndefined();
    expect(button("تنزيل CSV")).toBeUndefined();
    expect(button("مهمة جديدة")).toBeDefined();
  });

  it("puts the branch's open tasks under their days, and compares the team", async () => {
    await mount(<TasksPage isArabic />);
    expect(lists().at(-1)).toContain("view=open");
    const headings = Array.from(document.querySelectorAll("h2")).map((h) =>
      h.textContent?.trim(),
    );
    expect(headings).toEqual(["اليوم", "بلا موعد"]);
    expect(page()).toContain("تنتظر من يأخذها");
    await click(button("الفريق"));
    expect(page()).toContain("هدى");
    // One staff member's open tasks, straight from the comparison.
    await click(button("عرض المهام"));
    expect(lists().at(-1)).toContain("assignedTo=u3");
  });

  it("keeps the extra filters behind a button on a phone, with how many are on", async () => {
    await mount(<TasksPage isArabic />);
    const more = () => button("المزيد من التصفية");
    expect(more()?.getAttribute("aria-expanded")).toBe("false");
    await click(button("الفريق"));
    await click(button("عرض المهام"));
    expect(page()).toContain("المزيد من التصفية (1)");
    await click(button("المزيد من التصفية (1)"));
    expect(button("إخفاء التصفية")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("asks before finishing a task that has steps left, and says when it comes back", async () => {
    await mount(<TasksPage isArabic />);
    const tick = () => labelled<HTMLInputElement>("إنهاء: ترتيب المخزن");
    mocks.askConfirm.mockResolvedValueOnce(false);
    await click(tick());
    expect(sent("POST")).toEqual([]);
    mocks.askConfirm.mockResolvedValueOnce(true);
    answer = {
      ...task,
      status: "DONE",
      next: { id: "t9", taskNo: 20, dueOn: addDaysIso(today, 1) },
    };
    await click(tick());
    expect(sent("POST")).toEqual([
      ["/tasks/t1/status", { status: "DONE", note: null }],
    ]);
    expect(String(mocks.notify.mock.calls.at(-1)?.[0])).toContain("وتعود في");
    // No steps, so nothing to ask.
    mocks.askConfirm.mockClear();
    await click(labelled("إنهاء: الاتصال بالمورد"));
    expect(mocks.askConfirm).not.toHaveBeenCalled();
  });

  it("hides what the settings hide", async () => {
    mocks.hidden.list = "figures team moreFilters add export";
    await mount(<TasksPage isArabic />);
    expect(page()).not.toContain("أُنجزت آخر 7 أيام");
    expect(button("الفريق")).toBeUndefined();
    expect(button("مهمة جديدة")).toBeUndefined();
    expect(button("تنزيل CSV")).toBeUndefined();
    expect(page()).not.toContain("الأولوية");
  });

  it("writes a repeating task about a member, once its first day is chosen", async () => {
    goToTasks({ add: { member: { id: "m1", fullName: "منى" } } });
    await mount(<TasksPage isArabic />);
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.textContent).toContain("منى");
    await fill(named<HTMLInputElement>("title"), "متابعة العودة");
    await fill(named<HTMLSelectElement>("assignee"), "u3");
    await fill(named<HTMLSelectElement>("repeat"), "WEEKLY");
    await click(button("إضافة خطوة"));
    await fill(labelled<HTMLInputElement>("الخطوة 1"), "اتصال");
    await click(button("إضافة خطوة"));
    await click(button("حفظ"));
    expect(sent("POST")).toEqual([]);
    expect(page()).toContain("اختر يوماً لم يمضِ.");
    expect(document.activeElement).toBe(named("dueOn"));
    await fill(named<HTMLInputElement>("dueOn"), today);
    await click(button("حفظ"));
    expect(sent("POST")).toEqual([
      [
        "/tasks",
        {
          branchId: "b1",
          title: "متابعة العودة",
          details: null,
          priority: "NORMAL",
          dueOn: today,
          repeat: "WEEKLY",
          assignedToId: "u3",
          steps: ["اتصال"],
          memberId: "m1",
          feedbackId: null,
        },
      ],
    ]);
  });

  it("lets whoever cannot give tasks write only for themselves or the team", async () => {
    mocks.can.mockImplementation(
      (permission: string) => permission === "task.create",
    );
    goToTasks({ add: {} });
    await mount(<TasksPage isArabic />);
    const choices = named<HTMLSelectElement>("assignee");
    expect(Array.from(choices.options).map((o) => o.text)).toEqual([
      "من يأخذها من الفريق",
      "أنا",
    ]);
    expect(choices.value).toBe("u1");
  });

  it("ticks a step, and cancels only with a reason", async () => {
    goToTasks({ open: "t1" });
    await mount(<TasksPage isArabic />);
    const steps = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    );
    expect(steps.map((box) => box.checked)).toEqual([true, false]);
    await click(steps[1]!);
    expect(sent("POST")).toEqual([["/tasks/t1/steps/s2", { done: true }]]);
    mocks.askText.mockResolvedValueOnce(null);
    await click(button("إلغاء المهمة"));
    expect(sent("POST")).toHaveLength(1);
    mocks.askText.mockResolvedValueOnce(" لم تعد لازمة ");
    await click(button("إلغاء المهمة"));
    expect(sent("POST").at(-1)).toEqual([
      "/tasks/t1/status",
      { status: "CANCELLED", note: "لم تعد لازمة" },
    ]);
  });

  it("changes a task and gives it to somebody else in one form", async () => {
    goToTasks({ open: "t1" });
    await mount(<TasksPage isArabic />);
    await click(button("تعديل"));
    await fill(named<HTMLInputElement>("title"), "ترتيب المخزن الخلفي");
    await fill(named<HTMLSelectElement>("assignee"), "");
    await click(button("حفظ"));
    expect(sent("PATCH")).toEqual([
      [
        "/tasks/t1",
        {
          title: "ترتيب المخزن الخلفي",
          details: null,
          priority: "URGENT",
          dueOn: today,
          repeat: "DAILY",
          steps: [
            { id: "s1", title: "عد القطع" },
            { id: "s2", title: "كتابة الناقص" },
          ],
        },
      ],
    ]);
    expect(sent("POST")).toEqual([
      ["/tasks/t1/assign", { assignedToId: null }],
    ]);
  });
});

describe("TASKS-01: a member's tasks in their file", () => {
  const about = { member: { id: "m1", fullName: "منى" } };

  it("lists them and opens one on the page", async () => {
    await mount(<LinkedTasks about={about} isArabic />);
    expect(lists().at(-1)).toContain("memberId=m1");
    const line = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("ترتيب المخزن"),
    ) as HTMLButtonElement;
    await click(line);
    expect(window.location.hash).toBe("#/hr/tasks");
    expect(takeTasksVisit()).toEqual({ open: "t1" });
    await click(button("كتابة مهمة"));
    expect(takeTasksVisit()).toEqual({ add: about });
  });

  it("asks for nothing without the permission or when the settings hide it", async () => {
    mocks.can.mockReturnValue(false);
    await mount(<LinkedTasks about={about} isArabic />);
    expect(mocks.apiRequest).not.toHaveBeenCalled();
    expect(page()).toBe("");
  });
});

describe("TASKS-01: words", () => {
  it("groups by day and leaves out the empty groups", () => {
    const late = { ...row, id: "t3", dueOn: "2026-01-01", overdue: true };
    const far = { ...row, id: "t4", dueOn: addDaysIso(today, 30) };
    const near = { ...row, id: "t5", dueOn: addDaysIso(today, 7) };
    expect(
      byDay([late, row, near, far, free], today).map((one) => [
        one.group,
        one.rows.map((r) => r.id),
      ]),
    ).toEqual([
      ["overdue", ["t3"]],
      ["today", ["t1"]],
      ["week", ["t5"]],
      ["later", ["t4"]],
      ["none", ["t2"]],
    ]);
  });

  it("says when a task is due", () => {
    expect(dueText(row, today, true)).toBe("اليوم");
    expect(
      dueText({ dueOn: addDaysIso(today, 1), overdue: false }, today, true),
    ).toBe("غداً");
    expect(dueText(free, today, true)).toBe("بلا موعد");
    expect(
      dueText({ dueOn: "2026-01-01", overdue: true }, today, true),
    ).toContain("كان موعدها");
  });

  it("says who wrote a task, what changed and which steps are left", () => {
    const created = task.events[0]!;
    expect(eventText(created, true)).toBe("كُتبت");
    expect(eventText({ ...created, author: null }, true)).toBe(
      "كُتبت من تكرار المهمة السابقة",
    );
    expect(
      eventText({ ...created, type: "EDITED", body: "title,dueOn" }, true),
    ).toBe("تعديل: العنوان، الموعد");
    expect(eventText({ ...created, type: "ASSIGNED" }, true)).toBe(
      "تُركت لمن يأخذها",
    );
    expect(stepsLeft(row, true)?.message).toBe("بقيت خطوة واحدة لم تُعلَّم.");
    expect(stepsLeft(free, true)).toBeNull();
  });

  it("writes the file and the refusals in the reader's language", () => {
    const csv = tasksCsv([row], true);
    expect(csv).toContain("ترتيب المخزن");
    expect(csv).toContain("كل يوم");
    expect(
      taskError(new Error("Finish the steps of the task first"), true, "تعذر"),
    ).toBe("أكمل خطوات المهمة أولاً.");
    expect(taskError("?", true, "تعذر")).toBe("تعذر");
  });
});
