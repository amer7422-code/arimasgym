// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  notify: vi.fn(),
  can: vi.fn(),
  askConfirm: vi.fn(),
  askText: vi.fn(),
  layout: { hidden: "", required: "" },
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
vi.mock("../../shared/screenLayout/screenLayouts", () => {
  const has = (list: string, key: string) => list.split(" ").includes(key);
  return {
    useScreenLayout: () => ({}),
    isShown: (_layout: unknown, _group: string, key: string) =>
      !has(mocks.layout.hidden, key),
    fieldShown: (_layout: unknown, key: string) =>
      !has(mocks.layout.hidden, key),
    fieldRequired: (_layout: unknown, key: string) =>
      has(mocks.layout.required, key),
  };
});
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import { ApiError } from "../../api/client";
import CriteriaForm from "./CriteriaForm";
import EmployeeReviews from "./EmployeeReviews";
import MyReviews from "./MyReviews";
import ReviewsPage from "./ReviewsPage";
import {
  averageTone,
  changeWords,
  reviewError,
  reviewsCsv,
  stateWords,
  type MyReviews as Mine,
  type ReviewDetail,
  type ReviewHistory,
  type ReviewMonth,
  type ReviewMonthRow,
} from "./reviewsShared";

const row = (
  id: string,
  fullName: string,
  change: Partial<ReviewMonthRow>,
): ReviewMonthRow => ({
  employee: {
    employeeProfileId: id,
    employeeNo: 7,
    fullName,
    title: "استقبال",
  },
  own: false,
  state: "NONE",
  average: null,
  previousAverage: null,
  sharedAt: null,
  readAt: null,
  hasReply: false,
  ...change,
});
const month: ReviewMonth = {
  branchId: "b1",
  branchName: "فرع الرياض",
  month: "2026-12",
  today: "2026-12-28",
  rows: [
    row("e1", "سارة", {
      state: "READ",
      average: 4.5,
      previousAverage: 4,
      sharedAt: "2026-12-27T09:00:00.000Z",
      readAt: "2026-12-28T09:00:00.000Z",
      hasReply: true,
    }),
    row("e2", "هدى", {}),
    row("e3", "مريم", { own: true }),
  ],
  figures: { people: 3, drafts: 0, shared: 1, read: 1, average: 4.5 },
  can: { write: true, criteria: true },
};
const criteria = [
  { id: "c1", nameAr: "الالتزام", nameEn: "Reliability", help: null },
  { id: "c2", nameAr: "التعامل", nameEn: null, help: "مع الأعضاء والزملاء" },
];
const blank: ReviewDetail = {
  branchId: "b1",
  branchName: "فرع الرياض",
  month: "2026-12",
  employee: { employeeProfileId: "e2", fullName: "هدى", hasAccount: true },
  own: false,
  state: "NONE",
  review: null,
  facts: {
    through: "2026-12-27",
    attendance: {
      days: 22,
      present: 20,
      absent: 1,
      onLeave: 1,
      lateDays: 2,
      lateMinutes: 35,
      workedMinutes: 9600,
    },
    tasks: null,
    target: { percent: 104, reached: true },
    sessions: null,
    warnings: 0,
  },
  previousAverage: null,
  criteria,
  can: { write: true, reopen: false, remove: false, acknowledge: false },
};
const shared: ReviewDetail = {
  ...blank,
  employee: { employeeProfileId: "e1", fullName: "سارة", hasAccount: true },
  own: true,
  state: "SHARED",
  review: {
    id: "r1",
    average: 4.5,
    scores: [
      {
        criterionId: "c1",
        nameAr: "الالتزام",
        nameEn: "Reliability",
        score: 5,
        note: "تفتح الفرع في موعده",
      },
      {
        criterionId: "c2",
        nameAr: "التعامل",
        nameEn: null,
        score: 4,
        note: null,
      },
    ],
    strengths: "هدوء مع الأعضاء",
    improvements: null,
    privateNote: null,
    writtenBy: { id: "u9", name: "نور" },
    updatedAt: "2026-12-27T08:00:00.000Z",
    sharedBy: { id: "u9", name: "نور" },
    sharedAt: "2026-12-27T09:00:00.000Z",
    readAt: null,
    reply: null,
  },
  previousAverage: 4,
  criteria: [],
  can: { write: false, reopen: false, remove: false, acknowledge: true },
};
const mine: Mine = {
  employeeProfileId: "e1",
  reviews: ["2026-12", "2026-11", "2026-10", "2026-09"].map((one, index) => ({
    id: `r${index + 1}`,
    branchId: "b1",
    branchName: "فرع الرياض",
    month: one,
    average: 4.5,
    sharedAt: "2026-12-27T09:00:00.000Z",
    readAt: index === 0 ? null : "2026-12-28T09:00:00.000Z",
  })),
};
const history: ReviewHistory = {
  branchId: "b1",
  employeeProfileId: "e1",
  months: [
    { month: "2026-10", state: "READ", average: 3.5 },
    { month: "2026-11", state: "NONE", average: null },
    { month: "2026-12", state: "SHARED", average: 4.5 },
  ],
};

type Init = { method?: string; body?: unknown };
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));
const asked = (part: string) =>
  mocks.apiRequest.mock.calls.some(([url]) => (url as string).includes(part));

let detail: ReviewDetail = blank;
async function answer(url: string, init?: Init): Promise<unknown> {
  if (url.startsWith("/hr/reviews/history")) return history;
  if (url === "/hr/reviews/mine") return mine;
  if (url === "/hr/reviews/criteria") return criteria;
  if (url.startsWith("/hr/reviews?")) return month;
  if (url.endsWith("/acknowledge"))
    return {
      ...shared,
      state: "READ",
      can: { ...shared.can, acknowledge: false },
    };
  if (init?.method === "DELETE") return undefined;
  return detail;
}

let root: Root | null = null;
async function show(screen: ReactElement): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(screen));
  await act(async () => {
    await Promise.resolve();
  });
  return container;
}
const dialog = () => document.querySelector('[role="dialog"]');
async function press(text: string) {
  const found = [...document.querySelectorAll("button")].find((one) =>
    `${one.getAttribute("aria-label") ?? ""} ${one.textContent ?? ""}`.includes(
      text,
    ),
  );
  if (!found) throw new Error(`no button: ${text}`);
  await act(async () => {
    found.click();
  });
}
async function choose(criterion: string, score: number) {
  const radio = document.querySelector<HTMLInputElement>(
    `[name="score-${criterion}"][value="${score}"]`,
  );
  if (!radio) throw new Error(`no score: ${criterion} ${score}`);
  await act(async () => {
    radio.click();
  });
}
async function type(name: string, value: string) {
  const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[name="${name}"]`,
  );
  if (!field) throw new Error(`no field: ${name}`);
  const setter = Object.getOwnPropertyDescriptor(
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  detail = blank;
  mocks.layout.hidden = "";
  mocks.layout.required = "";
  mocks.can.mockReset().mockReturnValue(true);
  mocks.notify.mockReset();
  mocks.askConfirm.mockReset().mockResolvedValue(true);
  mocks.askText.mockReset().mockResolvedValue("");
  mocks.apiRequest.mockReset().mockImplementation(answer);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("REVIEWS-01 team reviews page", () => {
  it("shows the month, who has a review and who has none", async () => {
    const container = await show(<ReviewsPage isArabic />);
    const table = container.querySelector("table")?.textContent ?? "";
    expect(table).toContain("سارة");
    expect(table).toContain("قرأه الموظف");
    expect(table).toContain("4.5 من 5");
    expect(table).toContain("أعلى من الشهر السابق بـ 0.5");
    expect(table).toContain("معه رد");
    expect(table).toContain("لم يُكتب");
    expect(table).toContain("كتابة التقييم");
    // Nobody is offered to write their own.
    expect(container.querySelector('[aria-label*="مريم"]')).toBeNull();
    const next = container.querySelector<HTMLButtonElement>(
      'button[aria-label="الشهر التالي"]',
    );
    expect(next?.disabled).toBe(true);
    await press("الشهر السابق");
    expect(asked("month=2026-11")).toBe(true);
  });

  it("shows an employee their own reviews and asks for nobody else's", async () => {
    mocks.can.mockImplementation((code: string) => code === "hr.reviews.own");
    const container = await show(<ReviewsPage isArabic />);
    expect(container.textContent).toContain("تقييماتي");
    expect(container.querySelector("table")).toBeNull();
    expect(asked("/hr/reviews?")).toBe(false);
    for (const words of ["بنود التقييم", "تنزيل", "الشهر السابق"])
      expect(container.textContent).not.toContain(words);
  });

  it("saves a draft half done, with the month's figures beside it", async () => {
    await show(<ReviewsPage isArabic />);
    await press("كتابة التقييم");
    const text = dialog()?.textContent ?? "";
    expect(text).toContain("20 من 22");
    expect(text).toContain("تأخير 2");
    expect(text).toContain("104%");
    expect(text).toContain("مع الأعضاء والزملاء");
    await choose("c1", 4);
    await type("note-c1", "  ينظم وقته ");
    await press("حفظ كمسودة");
    expect(sent()).toEqual([
      {
        url: "/hr/reviews",
        method: "PUT",
        body: {
          branchId: "b1",
          month: "2026-12",
          employeeProfileId: "e2",
          scores: [{ criterionId: "c1", score: 4, note: "ينظم وقته" }],
          strengths: null,
          improvements: null,
          privateNote: null,
          share: false,
        },
      },
    ]);
    expect(mocks.askConfirm).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it("does not share while something is missing, and goes to it", async () => {
    mocks.layout.required = "improvements";
    await show(<ReviewsPage isArabic />);
    await press("كتابة التقييم");
    await choose("c1", 5);
    await press("مشاركة مع الموظف");
    expect(sent()).toEqual([]);
    expect(dialog()?.textContent).toContain("اختر درجة من 1 إلى 5");
    expect(document.activeElement?.getAttribute("name")).toBe("score-c2");

    await choose("c2", 3);
    await press("مشاركة مع الموظف");
    expect(sent()).toEqual([]);
    expect(document.activeElement?.getAttribute("name")).toBe("improvements");

    await type("improvements", "المتابعة بعد الزيارة");
    mocks.askConfirm.mockResolvedValueOnce(false);
    await press("مشاركة مع الموظف");
    expect(sent()).toEqual([]);

    await press("مشاركة مع الموظف");
    expect(sent()[0]?.body).toMatchObject({
      share: true,
      improvements: "المتابعة بعد الزيارة",
    });
    expect(dialog()).toBeNull();
  });

  it("says a refusal in Arabic and keeps the window", async () => {
    await show(<ReviewsPage isArabic />);
    await press("كتابة التقييم");
    await choose("c1", 5);
    mocks.apiRequest.mockRejectedValueOnce(
      new ApiError("The review items changed; open the review again", 409),
    );
    await press("حفظ كمسودة");
    expect(dialog()?.textContent).toContain("تغيرت بنود التقييم");
  });

  it("says that somebody without an account does not get it here", async () => {
    detail = {
      ...blank,
      employee: { ...blank.employee, hasAccount: false },
    };
    await show(<ReviewsPage isArabic />);
    await press("كتابة التقييم");
    expect(dialog()?.textContent).toContain("ليس لهذا الموظف حساب");
  });

  it("deletes a draft after asking", async () => {
    detail = {
      ...blank,
      state: "DRAFT",
      review: shared.review && { ...shared.review, id: "r9", sharedAt: null },
      can: { ...blank.can, remove: true },
    };
    await show(<ReviewsPage isArabic />);
    await press("كتابة التقييم");
    mocks.askConfirm.mockResolvedValueOnce(false);
    await press("حذف المسودة");
    expect(sent()).toEqual([]);
    await press("حذف المسودة");
    expect(sent()).toEqual([{ url: "/hr/reviews/r9", method: "DELETE" }]);
    expect(dialog()).toBeNull();
  });

  it("changes the items in their order, and not with an empty or repeated name", async () => {
    await show(<ReviewsPage isArabic />);
    await press("بنود التقييم");
    await press("إضافة بند");
    await press("حفظ البنود");
    expect(sent()).toEqual([]);
    expect(dialog()?.textContent).toContain("اكتب اسم البند");
    await type("nameAr-new-1", "الالتزام");
    expect(dialog()?.textContent).toContain("هذا الاسم مكرر");
    await type("nameAr-new-1", "النظافة");
    await press("نقل «النظافة» لأعلى");
    await press("حذف «الالتزام»");
    await press("حفظ البنود");
    expect(sent()).toEqual([
      {
        url: "/hr/reviews/criteria",
        method: "PUT",
        body: {
          criteria: [
            { nameAr: "النظافة", nameEn: null, help: null },
            {
              id: "c2",
              nameAr: "التعامل",
              nameEn: null,
              help: "مع الأعضاء والزملاء",
            },
          ],
        },
      },
    ]);
  });

  it("keeps the items as typed when the language changes", async () => {
    const onClose = vi.fn();
    await show(<CriteriaForm isArabic onClose={onClose} onSaved={vi.fn()} />);
    await type("nameAr-c1", "الانضباط");
    await act(async () =>
      root?.render(
        <CriteriaForm isArabic={false} onClose={onClose} onSaved={vi.fn()} />,
      ),
    );
    expect(dialog()?.textContent).toContain("Save the items");
    expect(
      document.querySelector<HTMLInputElement>('[name="nameAr-c1"]')?.value,
    ).toBe("الانضباط");
  });

  it("leaves out what the settings hide", async () => {
    mocks.layout.hidden = "scoreNote privateNote strengths export history";
    const container = await show(<ReviewsPage isArabic />);
    expect(container.textContent).not.toContain("تنزيل");
    await press("كتابة التقييم");
    await choose("c1", 5);
    for (const name of ["note-c1", "privateNote", "strengths"])
      expect(document.querySelector(`[name="${name}"]`), name).toBeNull();
    expect(document.querySelector('[name="improvements"]')).not.toBeNull();
    expect(asked("/history")).toBe(false);
  });
});

describe("REVIEWS-01 on other screens", () => {
  it("lets an employee read their review and confirm it with a reply", async () => {
    detail = shared;
    await show(<MyReviews isArabic />);
    await press("فتح تقييم ديسمبر 2026");
    expect(asked("/hr/reviews/mine/r1")).toBe(true);
    const text = dialog()?.textContent ?? "";
    expect(text).toContain("هدوء مع الأعضاء");
    expect(text).toContain("تفتح الفرع في موعده");
    expect(text).not.toContain("ملاحظة للإدارة");

    mocks.askText.mockResolvedValueOnce(null);
    await press("قرأت التقييم");
    expect(sent()).toEqual([]);
    mocks.askText.mockResolvedValueOnce(" شكراً ");
    await press("قرأت التقييم");
    expect(sent()).toEqual([
      {
        url: "/hr/reviews/r1/acknowledge",
        method: "POST",
        body: { reply: "شكراً" },
      },
    ]);
  });

  it("says so when the list could not be renewed after a reply", async () => {
    detail = shared;
    const container = await show(<MyReviews isArabic />);
    await press("فتح تقييم ديسمبر 2026");
    mocks.apiRequest.mockImplementation(async (url: string, init?: Init) => {
      if (url === "/hr/reviews/mine") throw new Error("offline");
      return answer(url, init);
    });
    await press("قرأت التقييم");
    // The list itself: the open window has items of its own.
    expect(
      container.querySelectorAll('[aria-label="تقييماتي"] > ul > li'),
    ).toHaveLength(4);
    expect(container.textContent).toContain("offline");
    mocks.apiRequest.mockImplementation(answer);
    await press("إعادة المحاولة");
    expect(container.textContent).not.toContain("offline");
  });

  it('shows the latest three in "My attendance", and nothing when there is none', async () => {
    const container = await show(<MyReviews compact isArabic />);
    expect(container.querySelectorAll("li")).toHaveLength(3);
    expect(container.textContent).toContain("كل تقييماتي");

    mocks.apiRequest.mockResolvedValue({
      employeeProfileId: null,
      reviews: [],
    });
    expect((await show(<MyReviews compact isArabic />)).innerHTML).toBe("");
    mocks.apiRequest.mockRejectedValue(new Error("offline"));
    expect((await show(<MyReviews compact isArabic />)).innerHTML).toBe("");
  });

  it("shows the months in the employee file, for whoever reads the team's reviews", async () => {
    const container = await show(
      <EmployeeReviews employeeProfileId="e1" isArabic />,
    );
    expect(container.textContent).toContain("تقييمات الشهر في هذا الفرع");
    expect(container.textContent).toContain("4.5 من 5");
    mocks.apiRequest.mockClear();
    mocks.layout.hidden = "employeeFile";
    expect(
      (await show(<EmployeeReviews employeeProfileId="e1" isArabic />))
        .innerHTML,
    ).toBe("");
    mocks.layout.hidden = "";
    mocks.can.mockImplementation((code: string) => code === "hr.reviews.own");
    expect(
      (await show(<EmployeeReviews employeeProfileId="e1" isArabic />))
        .innerHTML,
    ).toBe("");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});

describe("REVIEWS-01 words", () => {
  it("compares with the month before", () => {
    expect(changeWords(4, 4, true)).toBe("كالشهر السابق");
    expect(changeWords(3.2, 4, true)).toBe("أقل من الشهر السابق بـ 0.8");
    expect(changeWords(4, null, true)).toBeNull();
  });

  it("says each state, to the writer and to the employee", () => {
    expect(stateWords("SHARED").ar).toBe("بانتظار قراءته");
    expect(stateWords("SHARED", true).ar).toBe("جديد");
    expect([1, 2.5, 3.9, 4].map(averageTone)).toEqual([
      "danger",
      "warning",
      "info",
      "success",
    ]);
    expect(reviewError(new ApiError("Something new", 400), true, "x")).toBe(
      "Something new",
    );
  });

  it("writes one line for each employee in the file", () => {
    const lines = reviewsCsv(month, true).trim().split(/\r?\n/);
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("سارة");
    expect(lines[1]).toContain("2026-12-27");
  });
});
