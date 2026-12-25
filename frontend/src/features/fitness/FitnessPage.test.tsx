// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Init = { method?: string; body?: unknown };
const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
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
  fieldShown: () => true,
  fieldRequired: () => false,
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import FitnessPage from "./FitnessPage";
import MemberFitnessPanel from "./MemberFitnessPanel";
import PackageTemplatesEditor from "./PackageTemplatesEditor";
import {
  endOfWeeks,
  goToFitness,
  importProblem,
  linesToSend,
  newLine,
  planAsText,
  takeFitnessVisit,
  type Exercise,
  type Meal,
  type MemberPlans,
  type PackageTemplates,
  type Plan,
  type PlanFigures,
  type PlanSummary,
  type Template,
} from "./fitnessShared";

const squat: Exercise = {
  id: "x1",
  name: "سكوات",
  muscleGroup: "LEGS",
  equipment: "بار",
  instructions: null,
  videoUrl: null,
  isActive: true,
};
const oldPress: Exercise = {
  ...squat,
  id: "x2",
  name: "ضغط قديم",
  muscleGroup: "CHEST",
  isActive: false,
};
const oats: Meal = {
  id: "f1",
  name: "شوفان",
  slot: "BREAKFAST",
  ingredients: null,
  preparation: null,
  allergens: "حليب",
  calories: 350,
  proteinG: 15,
  carbsG: 50,
  fatG: 8,
  isActive: true,
};
const summary: PlanSummary = {
  id: "p1",
  kind: "WORKOUT",
  name: "خطة القوة",
  goal: null,
  days: 2,
  startsOn: "2026-12-20",
  endsOn: "2027-01-16",
  state: "CURRENT",
  lineCount: 1,
  member: { id: "m1", memberNo: 7, fullName: "أحمد" },
  createdBy: { id: "u1", name: "سارة" },
  createdAt: "2026-12-20T08:00:00.000Z",
  fromPackage: false,
  endedAt: null,
};
const plan: Plan = {
  ...summary,
  note: "اشرب الماء",
  endedBy: null,
  canManage: true,
  totals: [],
  lines: [
    {
      dayNo: 1,
      exerciseId: "x1",
      mealId: null,
      name: "سكوات",
      slot: null,
      sets: 4,
      reps: "8-10",
      weight: null,
      minutes: null,
      restSeconds: 90,
      amount: null,
      note: null,
      exercise: squat,
      meal: null,
    },
  ],
};
const template: Template = {
  id: "t1",
  kind: "WORKOUT",
  name: "قالب المبتدئ",
  goal: "لياقة",
  note: null,
  days: 2,
  weeks: 4,
  isActive: true,
  lineCount: 1,
  packageCount: 0,
  createdBy: { id: "u1", name: "سارة" },
  dailyCalories: null,
  totals: [],
  lines: plan.lines,
};
const figures: PlanFigures = {
  kind: "WORKOUT",
  days: 30,
  running: 12,
  writtenThisWeek: 3,
  subscribedMembers: 20,
  membersWithPlan: 10,
  averageDailyCalories: null,
  withVideo: 4,
  written: 9,
  fromPackage: 2,
  writers: [{ id: "u1", name: "سارة", count: 7 }],
  most: [{ name: "سكوات", count: 11 }],
  calorieBands: [],
  months: [
    { month: "2026-11", count: 2 },
    { month: "2026-12", count: 9 },
  ],
};
const one = <T,>(item: T) => ({
  items: [item],
  total: 1,
  page: 1,
  pageSize: 20,
});
let running: MemberPlans;
let packageTemplates: PackageTemplates;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.hidden.list = "";
  running = { memberId: "m1", canManage: true, plans: [] };
  packageTemplates = {
    planId: "k1",
    assignOnSale: false,
    workout: null,
    meal: null,
  };
  for (const mock of [
    mocks.apiRequest,
    mocks.askConfirm,
    mocks.notify,
    mocks.can,
  ])
    mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method === "PUT" && path === "/plans/k1/fitness-templates")
      return {
        ...packageTemplates,
        workout: {
          id: "t1",
          name: template.name,
          days: 2,
          weeks: 4,
          isActive: true,
        },
      };
    if (path === "/fitness/library/import") {
      const { dryRun } = init?.body as { dryRun: boolean };
      return {
        dryRun,
        ok: true,
        imported: dryRun ? 0 : 1,
        summary: { rows: 2, alreadyThere: 1 },
        errors: [],
      };
    }
    if (init?.method === "POST") return plan;
    if (path.startsWith("/fitness/plans/figures")) return figures;
    if (path === "/fitness/exercises") return [squat, oldPress];
    if (path === "/fitness/meals") return [oats];
    if (path === "/fitness/templates/t1") return template;
    if (path.startsWith("/fitness/templates")) return [template];
    if (path.startsWith("/fitness/plans/members-without"))
      return one({
        id: "m2",
        memberNo: 8,
        fullName: "منى",
        planName: "شهري",
        endDate: "2027-01-20",
        trainerName: null,
      });
    if (path === "/fitness/plans/p1") return plan;
    if (path.startsWith("/fitness/plans?")) return one(summary);
    if (path.endsWith("/fitness-plans")) return running;
    if (path.endsWith("/health-profile"))
      return {
        injuries: "ركبة",
        medicalConditions: null,
        allergies: "مكسرات",
        doctorClearance: null,
      };
    if (path === "/plans/k1/fitness-templates") return packageTemplates;
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  takeFitnessVisit();
});

const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
const field = <T extends HTMLElement>(label: string) => {
  const found = Array.from(document.querySelectorAll("label")).find((l) =>
    l.textContent?.trim().startsWith(label),
  );
  return document.getElementById(found?.htmlFor ?? "") as T;
};
async function fill(
  element: HTMLInputElement | HTMLSelectElement,
  value: string,
) {
  const select = element instanceof HTMLSelectElement;
  const proto = select
    ? HTMLSelectElement.prototype
    : HTMLInputElement.prototype;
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
const click = (target: HTMLElement) => act(async () => target.click());

async function mount(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
}

describe("FIT-PLANS-01: the workouts and nutrition page", () => {
  it("shows only the parts the reader may open and the settings keep", async () => {
    mocks.can.mockImplementation(
      (permission: string) => permission === "fitness.library.manage",
    );
    mocks.hidden.list = "meals";
    await mount(<FitnessPage isArabic />);
    expect(button("خطط الأعضاء")).toBeUndefined();
    expect(button("التغذية")).toBeUndefined();
    expect(button("قوالب التمارين")).toBeDefined();
    expect(document.body.textContent).toContain("قالب المبتدئ");
    await click(button("مكتبة التمارين"));
    expect(document.body.textContent).toContain("سكوات");
    expect(document.body.textContent).toContain("موقوف");
  });

  it("writes a member's plan from a template, minding their health profile", async () => {
    goToFitness({ kind: "WORKOUT", member: { id: "m1", fullName: "أحمد" } });
    await mount(<FitnessPage isArabic />);
    expect(document.body.textContent).toContain("إصابات: ركبة");
    expect(document.body.textContent).not.toContain("مكسرات");
    await fill(field<HTMLSelectElement>("ابدأ من قالب"), "t1");
    expect(field<HTMLInputElement>("اسم الخطة").value).toBe("قالب المبتدئ");
    await fill(field<HTMLInputElement>("تبدأ في"), "2026-12-26");
    await click(button("حفظ الخطة"));
    expect(mocks.askConfirm).not.toHaveBeenCalled();
    expect(sent("POST")).toEqual([
      [
        "/fitness/plans",
        expect.objectContaining({
          memberId: "m1",
          kind: "WORKOUT",
          templateId: "t1",
          replace: false,
          days: 2,
          startsOn: "2026-12-26",
          lines: [
            expect.objectContaining({ dayNo: 1, exerciseId: "x1", sets: 4 }),
          ],
        }),
      ],
    ]);
    // The saved plan opens, ready to print or copy.
    expect(document.getElementById("fitness-print-view")).not.toBeNull();
    expect(button("طباعة")).toBeDefined();
  });

  it("ends a running plan only once the writer agrees", async () => {
    running = { ...running, plans: [summary] };
    goToFitness({ kind: "WORKOUT", member: { id: "m1", fullName: "أحمد" } });
    await mount(<FitnessPage isArabic />);
    await fill(field<HTMLSelectElement>("ابدأ من قالب"), "t1");
    mocks.askConfirm.mockResolvedValueOnce(false);
    await click(button("حفظ الخطة"));
    expect(sent("POST")).toEqual([]);
    mocks.askConfirm.mockResolvedValueOnce(true);
    await click(button("حفظ الخطة"));
    expect(sent("POST")).toEqual([
      ["/fitness/plans", expect.objectContaining({ replace: true })],
    ]);
  });

  it("asks for a line and offers no exercise that is switched off", async () => {
    goToFitness({ kind: "WORKOUT", member: { id: "m1", fullName: "أحمد" } });
    await mount(<FitnessPage isArabic />);
    await fill(field<HTMLInputElement>("اسم الخطة"), "خطة أحمد");
    await click(button("حفظ الخطة"));
    expect(sent("POST")).toEqual([]);
    expect(document.body.textContent).toContain("أضف سطراً واحداً على الأقل.");
    expect(button("ضغط قديم")).toBeUndefined();
    await click(button("سكوات"));
    await click(button("حفظ الخطة"));
    expect(sent("POST")).toHaveLength(1);
  });

  it("lists the members who have no plan", async () => {
    await mount(<FitnessPage isArabic />);
    expect(document.body.textContent).toContain("خطة القوة");
    await fill(field<HTMLSelectElement>("المعروض"), "without");
    expect(document.body.textContent).toContain("منى");
    expect(button("كتابة خطة")).toBeDefined();
  });
});

describe("FIT-PLANS-02: figures, filters and the import", () => {
  it("shows the figures above the plans and hides them from the settings", async () => {
    await mount(<FitnessPage isArabic />);
    const card = document.querySelector('[data-kpi="fitness.members"]');
    expect(card?.textContent).toContain("10");
    expect(card?.textContent).toContain("من أصحاب الاشتراكات السارية");
    expect(field("كُتبت من")).not.toBeNull();
    act(() => root?.unmount());
    root = undefined;
    container?.remove();
    mocks.hidden.list = "figures moreFilters analytics";
    await mount(<FitnessPage isArabic />);
    expect(document.querySelector("[data-kpi]")).toBeNull();
    expect(field("كُتبت من")).toBeNull();
    expect(button("التحليلات")).toBeUndefined();
  });

  it("sends the filters and clears them", async () => {
    await mount(<FitnessPage isArabic />);
    const last = () =>
      mocks.apiRequest.mock.calls
        .map(([path]) => String(path))
        .filter((path) => path.startsWith("/fitness/plans?"))
        .at(-1);
    await fill(field<HTMLSelectElement>("الفيديو"), "yes");
    await fill(field<HTMLInputElement>("كُتبت من"), "2026-12-01");
    expect(last()).toContain("video=yes");
    expect(last()).toContain("from=2026-12-01");
    await click(button("مسح التصفية (2)"));
    expect(last()).not.toContain("video");
  });

  it("tells who writes the plans and what they hold", async () => {
    await mount(<FitnessPage isArabic />);
    await click(button("التحليلات"));
    expect(document.body.textContent).toContain("10 من 20 عضواً");
    expect(document.body.textContent).toContain("سارة");
    expect(document.body.textContent).toContain("سكوات");
    expect(document.body.textContent).not.toContain("السعرات في اليوم");
    await fill(field<HTMLSelectElement>("الفترة"), "90");
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/fitness/plans/figures?branchId=b1&kind=WORKOUT&days=90",
    );
  });

  it("checks a file before it is saved to the library", async () => {
    await mount(<FitnessPage isArabic />);
    await click(button("مكتبة التمارين"));
    await click(button("استيراد من ملف"));
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"]',
    )!;
    const csv = "name,muscle\nسحب,BACK\nسكوات,LEGS";
    const file = new File([csv], "exercises.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csv });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("1 جديدة، و1 موجودة من قبل");
    await click(button("حفظ في المكتبة"));
    expect(sent("POST")).toEqual([
      ["/fitness/library/import", { kind: "WORKOUT", dryRun: true, csv }],
      ["/fitness/library/import", { kind: "WORKOUT", dryRun: false, csv }],
    ]);
    expect(mocks.notify).toHaveBeenCalled();
  });
});

describe("FIT-PLANS-01: in the member's file and in a package", () => {
  it("shows the running plan and offers to write the kind that is missing", async () => {
    running = { ...running, plans: [summary] };
    await mount(
      <MemberFitnessPanel isArabic memberId="m1" memberName="أحمد" />,
    );
    expect(document.body.textContent).toContain("خطة القوة");
    await click(button("كتابة خطة"));
    expect(takeFitnessVisit()).toEqual({
      kind: "MEAL",
      member: { id: "m1", fullName: "أحمد" },
    });
  });

  it("reads the member's plans again after a sale", async () => {
    const reads = () =>
      mocks.apiRequest.mock.calls.filter(
        ([path]) => path === "/members/m1/fitness-plans",
      ).length;
    await mount(
      <MemberFitnessPanel isArabic memberId="m1" memberName="أحمد" version="" />,
    );
    const before = reads();
    await act(async () =>
      root?.render(
        <MemberFitnessPanel
          isArabic
          memberId="m1"
          memberName="أحمد"
          version="s1"
        />,
      ),
    );
    expect(reads()).toBe(before + 1);
  });

  it("says a file's mistakes in Arabic", () => {
    expect(importProblem("at most 80 characters", true)).toBe(
      "80 حرفاً على الأكثر",
    );
    expect(importProblem("one of CHEST, BACK", true)).toContain("النموذج");
    expect(importProblem("at most 80 characters", false)).toBe(
      "at most 80 characters",
    );
  });

  it("stays away from somebody who may not read plans", async () => {
    mocks.can.mockReturnValue(false);
    await mount(
      <MemberFitnessPanel isArabic memberId="m1" memberName="أحمد" />,
    );
    expect(document.body.textContent).toBe("");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("saves a package's templates and says when sales do not give them", async () => {
    await mount(<PackageTemplatesEditor isArabic planId="k1" />);
    expect(document.body.textContent).toContain("لن تُعطى الآن");
    await fill(field<HTMLSelectElement>("قالب التمارين"), "t1");
    await click(button("حفظ القوالب"));
    expect(sent("PUT")).toEqual([
      [
        "/plans/k1/fitness-templates",
        { workoutTemplateId: "t1", mealTemplateId: null },
      ],
    ]);
    expect(document.body.textContent).toContain("حُفظت قوالب الباقة.");
  });
});

describe("FIT-PLANS-01: helpers", () => {
  it("sends lines day by day and drops the days the plan no longer has", () => {
    const lines = [newLine(2, squat), newLine(1, squat), newLine(3, squat)];
    expect(linesToSend("WORKOUT", 2, lines).map((l) => l.dayNo)).toEqual([
      1, 2,
    ]);
    expect(linesToSend("MEAL", 1, [newLine(1, oats)])).toEqual([
      { dayNo: 1, mealId: "f1", slot: "BREAKFAST", amount: null, note: null },
    ]);
  });

  it("counts a plan's weeks with both ends", () => {
    expect(endOfWeeks("2026-12-26", 4)).toBe("2027-01-22");
    expect(endOfWeeks("2026-12-26", null)).toBe("");
  });

  it("writes the plan as plain words, rest days included", () => {
    const words = planAsText(plan, true);
    expect(words).toContain("- سكوات (4 × 8-10 · راحة 90 ث)");
    expect(words).toContain("اليوم 2\nراحة");
    expect(words.endsWith("اشرب الماء")).toBe(true);
  });
});
