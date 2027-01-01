// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Init = { method?: string; body?: unknown };
const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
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
  fieldShown: () => true,
  fieldRequired: () => false,
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({ askText: mocks.askText }));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import FeedbackPage from "./FeedbackPage";
import MemberFeedbackPanel from "./MemberFeedbackPanel";
import {
  eventText,
  feedbackCsv,
  feedbackError,
  goToFeedback,
  takeFeedbackVisit,
  type Feedback,
  type FeedbackFigures,
  type FeedbackRow,
} from "./feedbackShared";

const row: FeedbackRow = {
  id: "f1",
  feedbackNo: 12,
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  kind: "COMPLAINT",
  source: "STAFF",
  category: "EQUIPMENT",
  priority: "URGENT",
  status: "NEW",
  details: "جهاز المشي متوقف",
  member: { id: "m1", memberNo: 7, fullName: "منى" },
  contactName: null,
  aboutStaff: null,
  assignedTo: null,
  dueOn: null,
  overdue: false,
  rating: null,
  createdBy: { id: "u2", name: "سارة" },
  createdAt: "2026-12-20T08:00:00.000Z",
  closedAt: null,
};
const feedback: Feedback = {
  ...row,
  contactPhone: null,
  resolution: null,
  closedBy: null,
  ratingNote: null,
  ratedAt: null,
  can: { manage: true, work: true, reopen: false, note: true, rate: false },
  events: [
    {
      id: "e1",
      type: "CREATED",
      body: null,
      status: null,
      person: null,
      rating: null,
      author: { id: "u2", name: "سارة" },
      createdAt: "2026-12-20T08:00:00.000Z",
    },
  ],
};
const figures: FeedbackFigures = {
  from: "2026-11-26",
  to: "2026-12-25",
  total: 9,
  unread: 2,
  open: 4,
  overdue: 1,
  complaints: 6,
  suggestions: 3,
  ratings: 2,
  averageRating: 4.5,
  visitRatings: 0,
  averageVisitRating: null,
  averageDaysToClose: 1.5,
  categories: [
    { category: "EQUIPMENT", complaints: 6, suggestions: 0, open: 3 },
    { category: "CLEANLINESS", complaints: 0, suggestions: 3, open: 1 },
  ],
  handlers: [{ id: "u3", name: "خالد", open: 2, closed: 5 }],
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let opened: Feedback = feedback;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  window.location.hash = "";
  mocks.hidden.list = "";
  opened = feedback;
  for (const mock of [mocks.apiRequest, mocks.askText, mocks.notify, mocks.can])
    mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method) return opened;
    if (path.startsWith("/feedback/staff"))
      return [
        { id: "u1", name: "أنا", canHandle: true },
        { id: "u3", name: "خالد", canHandle: true },
        { id: "u4", name: "هدى", canHandle: false },
      ];
    if (path.startsWith("/feedback/figures")) return figures;
    if (path.startsWith("/feedback?"))
      return { items: [row], total: 1, page: 1, pageSize: 20 };
    if (path === "/feedback/f1") return opened;
    if (path.startsWith("/tasks?"))
      return { items: [], total: 0, page: 1, pageSize: 5 };
    if (path === "/members/m1/feedback")
      return { memberId: "m1", canCreate: true, items: [row] };
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  takeFeedbackVisit();
});

const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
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
const click = (target: HTMLElement) => act(async () => target.click());
const choices = (name: string) =>
  Array.from(named<HTMLSelectElement>(name).options).map((o) => o.text);
const page = () => document.body.textContent ?? "";

async function mount(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
}

describe("CARE-01: the complaints and suggestions page", () => {
  it("keeps the figures, the analytics and the file to whoever sees the branch's list", async () => {
    mocks.can.mockImplementation(
      (permission: string) => permission === "feedback.create",
    );
    await mount(<FeedbackPage isArabic />);
    expect(page()).toContain("جهاز المشي متوقف");
    expect(page()).toContain("ترى هنا ما سجّلته وما أُسند إليك.");
    expect(button("التحليلات")).toBeUndefined();
    expect(button("تنزيل CSV")).toBeUndefined();
    expect(button("شكوى أو مقترح جديد")).toBeDefined();
    expect(
      mocks.apiRequest.mock.calls.some(([path]) =>
        String(path).startsWith("/feedback/figures"),
      ),
    ).toBe(false);
  });

  it("shows the manager the six figures and what the cases are about", async () => {
    await mount(<FeedbackPage isArabic />);
    expect(page()).toContain("غير مقروءة");
    await click(button("التحليلات"));
    expect(page()).toContain("الأجهزة والمعدات");
    expect(page()).toContain("خالد");
    expect(page()).toContain("متوسط أيام الرد");
  });

  it("hides what the settings hide", async () => {
    mocks.hidden.list = "figures analytics moreFilters record export";
    await mount(<FeedbackPage isArabic />);
    expect(page()).not.toContain("غير مقروءة");
    expect(button("التحليلات")).toBeUndefined();
    expect(button("شكوى أو مقترح جديد")).toBeUndefined();
    expect(button("تنزيل CSV")).toBeUndefined();
    expect(page()).not.toContain("سُجّلت من");
  });

  it("records a case from the member's file once everything is written", async () => {
    goToFeedback({ member: { id: "m1", fullName: "منى" } });
    expect(window.location.hash).toBe("#/feedback");
    await mount(<FeedbackPage isArabic />);
    expect(page()).toContain("منى");
    await click(button("حفظ"));
    expect(page()).toContain("اختر التصنيف.");
    expect(sent("POST")).toEqual([]);
    await fill(named<HTMLSelectElement>("category"), "EQUIPMENT");
    await fill(
      named<HTMLTextAreaElement>("details"),
      "جهاز المشي متوقف منذ أسبوع",
    );
    // Nobody records a case about themselves, and only who may handle one is offered.
    expect(choices("aboutStaff")).toEqual(["لا أحد", "خالد", "هدى"]);
    expect(choices("assignee")).toEqual(["لم يُحدد", "أنا", "خالد"]);
    await fill(named<HTMLSelectElement>("assignee"), "u3");
    await fill(named<HTMLSelectElement>("aboutStaff"), "u3");
    expect(named<HTMLSelectElement>("assignee").value).toBe("");
    await click(button("حفظ"));
    expect(sent("POST")).toEqual([
      [
        "/feedback",
        expect.objectContaining({
          branchId: "b1",
          kind: "COMPLAINT",
          category: "EQUIPMENT",
          memberId: "m1",
          contactName: null,
          aboutUserId: "u3",
          assignedToId: null,
        }),
      ],
    ]);
    // The saved case opens.
    expect(page()).toContain("ما حدث");
  });

  it("closes a case only with an answer", async () => {
    goToFeedback({ open: "f1" });
    await mount(<FeedbackPage isArabic />);
    await click(button("تم حلها"));
    await click(button("حفظ الرد والإغلاق"));
    expect(page()).toContain("اكتب الرد.");
    expect(sent("POST")).toEqual([]);
    await fill(named<HTMLTextAreaElement>("answer"), "أُصلح الجهاز");
    await click(button("حفظ الرد والإغلاق"));
    expect(sent("POST")).toEqual([
      ["/feedback/f1/status", { status: "RESOLVED", note: "أُصلح الجهاز" }],
    ]);
  });

  it("gives a case to a staff member without touching the rest", async () => {
    goToFeedback({ open: "f1" });
    await mount(<FeedbackPage isArabic />);
    await fill(named<HTMLSelectElement>("assignee"), "u3");
    await click(button("حفظ المتابعة"));
    expect(sent("POST")).toEqual([
      ["/feedback/f1/assign", { assignedToId: "u3" }],
    ]);
    expect(sent("PATCH")).toEqual([]);
  });

  it("offers a closed case only its rating and reopening with a reason", async () => {
    opened = {
      ...feedback,
      status: "RESOLVED",
      resolution: "أُصلح الجهاز",
      closedAt: "2026-12-21T08:00:00.000Z",
      can: { manage: false, work: false, reopen: true, note: true, rate: true },
    };
    mocks.askText.mockResolvedValue("توقف مرة أخرى");
    goToFeedback({ open: "f1" });
    await mount(<FeedbackPage isArabic />);
    expect(button("تم حلها")).toBeUndefined();
    expect(button("حفظ المتابعة")).toBeUndefined();
    expect(button("تسجيل رأي صاحبها")).toBeDefined();
    await click(button("إعادة الفتح"));
    expect(sent("POST")).toEqual([
      ["/feedback/f1/status", { status: "IN_PROGRESS", note: "توقف مرة أخرى" }],
    ]);
  });
});

describe("the member's file", () => {
  it("lists the member's cases and opens one on its page", async () => {
    await mount(
      <MemberFeedbackPanel isArabic memberId="m1" memberName="منى" />,
    );
    expect(page()).toContain("شكوى #12");
    await click(
      Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("#12"),
      ) as HTMLButtonElement,
    );
    expect(takeFeedbackVisit()).toEqual({ open: "f1" });
  });

  it("shows nothing to whoever has no part of the section", async () => {
    mocks.can.mockReturnValue(false);
    await mount(
      <MemberFeedbackPanel isArabic memberId="m1" memberName="منى" />,
    );
    expect(page()).toBe("");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});

describe("the words", () => {
  it("names what changed and what the answer was worth", () => {
    const event = feedback.events[0]!;
    expect(
      eventText({ ...event, type: "EDITED", body: "priority,dueOn" }, true),
    ).toBe("تعديل: الأولوية، موعد الرد");
    expect(eventText({ ...event, type: "RATED", rating: 4 }, false)).toBe(
      "The answer was rated 4 of 5",
    );
  });

  it("puts a refusal in the reader's language", () => {
    const refusal = new Error("This case is already rated");
    expect(feedbackError(refusal, true, "—")).toBe("قُيّم الرد من قبل.");
    expect(feedbackError(refusal, false, "—")).toBe(
      "This case is already rated",
    );
  });

  it("writes one line for each case in the file", () => {
    const file = feedbackCsv([row], true);
    expect(file).toContain("جهاز المشي متوقف");
    expect(file).toContain("منى");
  });
});
