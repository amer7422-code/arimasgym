// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  notify: vi.fn(),
  can: vi.fn(),
  confirm: vi.fn(),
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
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldShown: () => true,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));
vi.mock("../../shared/ui/ConfirmDialog", () => ({ askConfirm: mocks.confirm }));

import { ApiError } from "../../api/client";
import SalesTeamPage from "./SalesTeamPage";
import {
  movedText,
  salesTeamError,
  teamCsv,
  type HandoverOptions,
  type SalesCardData,
  type SalesTeam,
  type SalesTeamRow,
} from "./salesTeamShared";

const ALL = {
  sales: true,
  contacts: true,
  onTime: true,
  leads: true,
  tasks: true,
  review: true,
  attendance: true,
};
const row = (
  id: string,
  name: string,
  percent: number | null,
): SalesTeamRow => ({
  person: { id, name },
  sells: id !== "u3",
  target: percent === null ? null : { status: "BEHIND", percent },
  sales: { sold: "9000.00", target: "18000.00", currency: "SDG" },
  contacts: { total: 12, reached: 7 },
  onTime: { percent: 80, late: 1, missed: 2 },
  leads: { open: 5, converted: 3 },
  tasks: { done: 4, overdue: 1 },
  review: 4.5,
});
const sara = row("u1", "سارة", 50);
const omar = row("u2", "عمر", 30);
const gone = row("u3", "هدى", null);
const team: SalesTeam = {
  branchId: "b1",
  branchName: "فرع الرياض",
  month: "2027-01",
  today: "2027-01-02",
  daysLeft: 30,
  rows: [sara, omar, gone],
  mine: sara,
  ranking: [
    { rank: 1, person: sara.person, percent: 50, reached: false },
    { rank: 2, person: omar.person, percent: 30, reached: false },
  ],
  sees: ALL,
  can: { team: true, handover: true },
};
const cardOf = (one: SalesTeamRow): SalesCardData => ({
  branchId: "b1",
  month: "2027-01",
  today: "2027-01-02",
  daysLeft: 30,
  own: one.person.id === "u1",
  row: one,
  place: { rank: 1, of: 2 },
  attendance: {
    days: 20,
    present: 18,
    absent: 2,
    onLeave: 0,
    lateDays: 3,
    lateMinutes: 40,
  },
  sees: ALL,
});
const options: HandoverOptions = {
  branchId: "b1",
  holders: [
    {
      person: gone.person,
      sells: false,
      subscriptions: 12,
      members: 9,
      openLeads: 2,
      openFollowUps: 0,
    },
  ],
  receivers: [
    { person: sara.person, takesLeads: true, takesFollowUps: true },
    { person: omar.person, takesLeads: false, takesFollowUps: true },
  ],
};

type Init = { method?: string; body?: unknown };
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));
const answers = (data: SalesTeam) => async (url: string) => {
  if (url.startsWith("/sales-team/card"))
    return cardOf(url.includes("userId=u2") ? omar : sara);
  if (url.startsWith("/sales-team/handovers"))
    return { items: [], total: 0, page: 1, pageSize: 20 };
  if (url.startsWith("/sales-team/handover?")) return options;
  if (url === "/sales-team/handover") return { handovers: [] };
  if (url.startsWith("/targets/history"))
    return { branchId: "b1", sellerId: "u1", months: [] };
  return data;
};

let root: Root | null = null;
const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
async function show(screen: ReactElement): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(screen));
  await settle();
  return container;
}
async function press(text: string, role = "button") {
  const found = [...document.querySelectorAll<HTMLElement>(role)].find((one) =>
    (one.textContent ?? "").includes(text),
  );
  if (!found) throw new Error(`no button: ${text}`);
  await act(async () => found.click());
  await settle();
}
const tabs = () =>
  [...document.querySelectorAll('[role="tab"]')].map((one) => one.textContent);
const tick = (name: string) =>
  act(async () => {
    document.querySelector<HTMLInputElement>(`[name="${name}"]`)?.click();
  });
async function writeReason(value: string) {
  const field = document.querySelector<HTMLTextAreaElement>('[name="reason"]');
  if (!field) throw new Error("no reason");
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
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
  mocks.hidden.list = "";
  mocks.can.mockReset().mockReturnValue(true);
  mocks.notify.mockReset();
  mocks.confirm.mockReset().mockResolvedValue(true);
  mocks.apiRequest.mockReset().mockImplementation(answers(team));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("SALES-TEAM-01 the sales team page", () => {
  it("shows a manager everybody's month, and opens one person's card", async () => {
    const container = await show(<SalesTeamPage isArabic />);
    expect(tabs()).toEqual(["الفريق", "الترتيب", "بطاقتي", "نقل العملاء"]);
    const text = container.textContent ?? "";
    expect(text).toContain("سارة");
    expect(text).toContain("50%");
    expect(text).toContain("بلا هدف");
    expect(text).toContain("بلا صلاحية بيع هنا الآن");
    const cards = [...container.querySelectorAll("button")].filter((one) =>
      (one.textContent ?? "").startsWith("البطاقة"),
    );
    await act(async () => cards[1]?.click());
    await settle();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("عمر");
    expect(dialog?.textContent).toContain("المركز 1 من 2");
    expect(dialog?.textContent).toContain("18 من 20");
  });

  it("hides the amounts, and every figure the reader may not see", async () => {
    mocks.apiRequest.mockImplementation(
      answers({
        ...team,
        rows: team.rows.map((one) => ({ ...one, sales: null, review: null })),
        sees: { ...ALL, sales: false, review: false },
      }),
    );
    mocks.hidden.list = "contacts";
    const container = await show(<SalesTeamPage isArabic />);
    const head = container.querySelector("thead")?.textContent ?? "";
    expect(head).toContain("من الهدف");
    for (const words of ["المبيعات", "التقييم", "التواصل"])
      expect(head).not.toContain(words);
    expect(container.textContent).not.toContain("9,000.00");
  });

  it("shows a seller their own card, and the ranking only when it is given", async () => {
    mocks.can.mockImplementation((code: string) => code === "target.own");
    const own: SalesTeam = {
      ...team,
      rows: [],
      ranking: [],
      can: { team: false, handover: false },
    };
    mocks.apiRequest.mockImplementation(answers(own));
    const container = await show(<SalesTeamPage isArabic />);
    expect(tabs()).toEqual(["بطاقتي"]);
    const text = container.textContent ?? "";
    expect(text).toContain("9,000.00");
    expect(text).toContain("تم الوصول في 7 منها");
    // The way to a page only for whoever can open it; one's own attendance is everybody's.
    const links = [...container.querySelectorAll("dl a")].map((one) =>
      one.getAttribute("href"),
    );
    expect(links).toEqual(["#/targets", "#/hr/attendance/me"]);
  });

  it("says so when there is nothing to show", async () => {
    mocks.apiRequest.mockImplementation(
      answers({
        ...team,
        rows: [],
        ranking: [],
        mine: null,
        can: { team: false, handover: false },
      }),
    );
    const container = await show(<SalesTeamPage isArabic />);
    expect(container.textContent).toContain("لا شيء لعرضه في هذا الشهر");
  });

  it("asks the server for another month", async () => {
    const container = await show(<SalesTeamPage isArabic />);
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="الشهر السابق"]')
        ?.click();
    });
    await settle();
    expect(
      mocks.apiRequest.mock.calls.some(([url]) =>
        (url as string).includes("month=2026-12"),
      ),
    ).toBe(true);
    // The answer is still January's, so it is not shown as December's.
    expect(container.querySelector("table")).toBeNull();
  });
});

describe("SALES-TEAM-01 handing customers over", () => {
  it("sends who takes over, what moves and why, after asking", async () => {
    await show(<SalesTeamPage isArabic />);
    await press("نقل العملاء", '[role="tab"]');
    expect(document.body.textContent).toContain("هدى");
    await press("نقل العملاء", "table button");
    const dialog = () => document.querySelector('[role="dialog"]');
    expect(dialog()?.textContent).toContain("مبيعات هدى السابقة");

    // Nobody chosen and no reason: nothing is sent.
    await press("نقل العملاء", '[role="dialog"] button[type="submit"]');
    expect(dialog()?.textContent).toContain("اختر من يستلم العملاء");
    expect(dialog()?.textContent).toContain("اكتب سبب النقل");
    expect(mocks.confirm).not.toHaveBeenCalled();

    // Omar's role does not cover leads, until the leads stay.
    const omarBox = () =>
      document.querySelector<HTMLInputElement>('[name="to-u2"]');
    expect(omarBox()?.disabled).toBe(true);
    await tick("part-LEADS");
    expect(omarBox()?.disabled).toBe(false);
    await tick("to-u2");
    await writeReason("  انتهاء العمل ");
    await press("نقل العملاء", '[role="dialog"] button[type="submit"]');
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("12 اشتراكاً"),
      }),
    );
    expect(sent()).toEqual([
      {
        url: "/sales-team/handover",
        method: "POST",
        body: {
          branchId: "b1",
          fromUserId: "u3",
          toUserIds: ["u2"],
          parts: ["SUBSCRIPTIONS"],
          reason: "انتهاء العمل",
        },
      },
    ]);
    expect(dialog()).toBeNull();
    expect(mocks.notify).toHaveBeenCalled();
  });

  it("is not there without the permission, or when the settings hide it", async () => {
    mocks.hidden.list = "handover ranking";
    await show(<SalesTeamPage isArabic />);
    expect(tabs()).toEqual(["الفريق", "بطاقتي"]);
  });
});

describe("SALES-TEAM-01 words", () => {
  it("counts in Arabic as people do", () => {
    const moved = (subscriptions: number, leads = 0, followUps = 0) =>
      movedText({ subscriptions, leads, followUps }, true);
    expect(moved(1)).toBe("اشتراك واحد");
    expect(moved(2)).toBe("اشتراكان");
    expect(moved(5)).toBe("5 اشتراكات");
    expect(moved(12, 2, 3)).toBe("12 اشتراكاً، عميلان محتملان، و3 متابعات");
    expect(movedText({ subscriptions: 1, leads: 0, followUps: 4 }, false)).toBe(
      "1 subscription and 4 follow-ups",
    );
  });

  it("says a refusal in Arabic, with the name it speaks of", () => {
    const words = (message: string) =>
      salesTeamError(new ApiError(message, 400), true, "x");
    expect(words("Omar does not work on the leads of this branch")).toContain(
      "Omar: لا يعمل على العملاء المحتملين",
    );
    expect(words("There is nothing of theirs to hand over")).toContain(
      "لا يوجد ما يُنقل",
    );
    expect(salesTeamError(null, true, "x")).toBe("x");
  });

  it("leaves the amounts out of the file of whoever may not see them", () => {
    const lines = (data: SalesTeam) => teamCsv(data, true).split("\n");
    expect(lines(team)).toHaveLength(4);
    expect(lines(team)[1]).toContain("9000.00");
    const less = lines({ ...team, sees: { ...ALL, sales: false } });
    expect(less.join("")).not.toContain("9000.00");
    expect(less[0]?.split(",").length).toBe(less[1]?.split(",").length);
  });
});
