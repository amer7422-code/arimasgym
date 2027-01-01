// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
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
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import { ApiError } from "../../api/client";
import TrainerTargetGlance from "./TrainerTargetGlance";
import TrainerTargetsInFile from "./TrainerTargetsInFile";
import TrainerTargetsPage from "./TrainerTargetsPage";
import {
  goalText,
  readWhole,
  renewalText,
  sessionsText,
  trainerTargetError,
  trainerTargetsCsv,
  type TrainerTargetHistory,
  type TrainerTargetRow,
  type TrainerTargets,
} from "./trainerTargetsShared";

const sara: TrainerTargetRow = {
  trainer: { id: "u1", name: "سارة" },
  trains: true,
  target: {
    id: "t1",
    sessions: 80,
    renewalPercent: 70,
    bonus: "500.00",
    currency: "SDG",
    note: null,
    updatedAt: "2027-01-02T08:00:00.000Z",
  },
  done: { sessions: 40, ended: 10, renewed: 6, renewalShare: 60 },
  progress: {
    status: "BEHIND",
    percent: 50,
    sessionsPercent: 50,
    renewalShare: 60,
    renewalReached: false,
    remaining: 40,
    expected: 60,
    perDay: 5.8,
  },
  bonus: { state: "RUNNING", noEmployeeFile: false },
  previous: { sessions: 75, renewalShare: 80, target: 70 },
};
const huda: TrainerTargetRow = {
  trainer: { id: "u2", name: "هدى" },
  trains: true,
  target: {
    id: "t2",
    sessions: 30,
    renewalPercent: null,
    bonus: null,
    currency: "SDG",
    note: null,
    updatedAt: "2027-01-02T08:00:00.000Z",
  },
  done: { sessions: 30, ended: 0, renewed: 0, renewalShare: null },
  progress: {
    status: "REACHED",
    percent: 100,
    sessionsPercent: 100,
    renewalShare: null,
    renewalReached: null,
    remaining: 0,
    expected: 20,
    perDay: null,
  },
  bonus: null,
  previous: { sessions: 12, renewalShare: null, target: null },
};
const omar: TrainerTargetRow = {
  trainer: { id: "u3", name: "عمر" },
  trains: true,
  target: null,
  done: { sessions: 3, ended: 0, renewed: 0, renewalShare: null },
  progress: null,
  bonus: null,
  previous: { sessions: 0, renewalShare: null, target: null },
};
const ranking = [
  { rank: 1, trainer: huda.trainer, percent: 100, sessions: 30, reached: true },
  { rank: 2, trainer: sara.trainer, percent: 50, sessions: 40, reached: false },
];
const page: TrainerTargets = {
  branchId: "b1",
  branchName: "فرع الرياض",
  currency: "SDG",
  month: "2027-01",
  today: "2027-01-25",
  daysInMonth: 31,
  daysLeft: 7,
  mine: null,
  trainers: [huda, sara, omar],
  ranking,
  can: { manage: true, copy: true, seeAll: true, seeBonuses: true },
};
const ownPage: TrainerTargets = {
  ...page,
  mine: sara,
  trainers: [],
  ranking: [],
  can: { manage: false, copy: false, seeAll: false, seeBonuses: false },
};
const history: TrainerTargetHistory = {
  branchId: "b1",
  trainerId: "u1",
  months: ["2026-11", "2026-12", "2027-01"].map((month, index) => ({
    month,
    target: index === 0 ? null : 70,
    renewalPercent: null,
    sessions: (index + 1) * 20,
    renewalShare: null,
    percent: index === 0 ? null : 85,
    status: index === 0 ? null : index === 1 ? "MISSED" : "BEHIND",
  })),
};

type Init = { method?: string; body?: unknown };
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));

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
const button = (text: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll("button")].find(
    (one) => one.textContent?.trim() === text,
  );
  if (!found) throw new Error(`no button: ${text}`);
  return found;
};
const press = (text: string) => act(async () => button(text).click());
const typeIn = (name: string, value: string) =>
  act(async () => {
    const field = document.querySelector<HTMLInputElement>(
      `input[name="${name}"]`,
    );
    if (!field) throw new Error(`no field: ${name}`);
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  for (const mock of [mocks.apiRequest, mocks.notify, mocks.can])
    mock.mockReset();
  mocks.hidden.list = "";
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string) =>
    path.startsWith("/trainer-targets/history") ? history : page,
  );
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("TRN-TARGETS-01 trainers' targets", () => {
  it("lists every trainer with their place, what they did and where the bonus stands", async () => {
    const screen = await show(<TrainerTargetsPage isArabic />);
    expect(mocks.apiRequest.mock.calls[0]?.[0]).toBe(
      "/trainer-targets?branchId=b1",
    );
    const rows = [...screen.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(3);
    const [first, second, third] = rows.map((row) => row.textContent ?? "");
    expect(first).toContain("هدى");
    expect(first).toContain("تحقق الهدف");
    expect(second).toContain("أقل من المتوقع حتى اليوم");
    expect(second).toContain("500.00");
    expect(second).toContain("تُحسم بعد انتهاء الشهر");
    expect(third).toContain("بلا هدف");
  });

  it("leaves out the bonus column for whoever may not see bonuses, and trainers without a target when hidden", async () => {
    mocks.hidden.list = "withoutTarget ranking";
    mocks.apiRequest.mockResolvedValue({
      ...page,
      can: { manage: false, copy: false, seeAll: true, seeBonuses: false },
    });
    const screen = await show(<TrainerTargetsPage isArabic />);
    const heads = [...screen.querySelectorAll("thead th")].map(
      (head) => head.textContent ?? "",
    );
    expect(heads.some((head) => head.includes("المكافأة"))).toBe(false);
    expect(heads.some((head) => head.includes("الترتيب"))).toBe(false);
    expect(screen.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(screen.textContent).not.toContain("تحديد الأهداف");
  });

  it("shows a trainer their own month, and the others only when the settings let them", async () => {
    mocks.can.mockImplementation((code: string) => code.endsWith(".own"));
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path.startsWith("/trainer-targets/history") ? history : ownPage,
    );
    const screen = await show(<TrainerTargetsPage isArabic />);
    const own = screen.querySelector('section[aria-label="هدفي"]');
    expect(own?.textContent).toContain("500.00");
    expect(
      own?.querySelector(".progress-ring")?.getAttribute("aria-label"),
    ).toContain(sessionsText(80, true));
    expect(screen.querySelector("table")).toBeNull();
    expect(screen.textContent).not.toContain("ترتيب المدربين");
    expect(mocks.apiRequest.mock.calls.map(([path]) => path)).toContain(
      "/trainer-targets/history?branchId=b1&trainerId=u1&months=6",
    );
  });

  it("marks the reader in the ranking", async () => {
    mocks.can.mockImplementation((code: string) => code.endsWith(".own"));
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path.startsWith("/trainer-targets/history")
        ? history
        : { ...ownPage, ranking },
    );
    const screen = await show(<TrainerTargetsPage isArabic />);
    expect(screen.querySelectorAll("ol li")).toHaveLength(2);
    expect(
      screen.querySelector('ol li[aria-current="true"]')?.textContent,
    ).toContain("سارة (أنت)");
  });

  it("writes only what changed, never one's own target, and takes one off when it is emptied", async () => {
    await show(<TrainerTargetsPage isArabic />);
    await press("تحديد الأهداف");
    expect(document.querySelector('input[name="sessions-u1"]')).toBeNull();
    await typeIn("sessions-u3", "٢٥");
    await typeIn("renewal-u3", "60%");
    await typeIn("bonus-u3", "1,250");
    await typeIn("sessions-u2", "");
    await press("حفظ الأهداف");
    expect(sent()).toEqual([
      {
        url: "/trainer-targets",
        method: "PUT",
        body: {
          branchId: "b1",
          month: "2027-01",
          targets: [
            {
              trainerId: "u3",
              sessions: 25,
              renewalPercent: 60,
              bonus: "1250",
              note: null,
            },
            { trainerId: "u2", sessions: null },
          ],
        },
      },
    ]);
    expect(mocks.notify).toHaveBeenCalledWith("حُفظت الأهداف.", {
      tone: "success",
    });
  });

  it("stops at a wrong number, and at a bonus without a number of sessions", async () => {
    await show(<TrainerTargetsPage isArabic />);
    await press("تحديد الأهداف");
    await typeIn("bonus-u3", "500");
    await press("حفظ الأهداف");
    expect(sent()).toEqual([]);
    expect(document.body.textContent).toContain("اكتب عدد الجلسات، مثل 80.");
    await typeIn("sessions-u3", "20");
    await typeIn("renewal-u3", "120");
    await press("حفظ الأهداف");
    expect(sent()).toEqual([]);
    expect(document.body.textContent).toContain("اكتب رقماً من 1 إلى 100.");
  });

  it("keeps a hidden field out of what is sent", async () => {
    mocks.hidden.list = "bonus note";
    await show(<TrainerTargetsPage isArabic />);
    await press("تحديد الأهداف");
    expect(document.querySelector('input[name="bonus-u3"]')).toBeNull();
    await typeIn("sessions-u3", "20");
    await press("حفظ الأهداف");
    expect(sent()[0]?.body).toEqual({
      branchId: "b1",
      month: "2027-01",
      targets: [{ trainerId: "u3", sessions: 20, renewalPercent: null }],
    });
  });

  it("copies the month before and says how many", async () => {
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path === "/trainer-targets/copy" ? { copied: 4, skipped: 1 } : page,
    );
    await show(<TrainerTargetsPage isArabic />);
    await press("نسخ أهداف الشهر السابق");
    expect(sent()[0]).toMatchObject({
      url: "/trainer-targets/copy",
      method: "POST",
      body: { branchId: "b1", month: "2027-01" },
    });
    expect(mocks.notify.mock.calls[0]?.[0]).toContain("4");
  });

  it("says what is missing when there is no target, and what went wrong when it cannot load", async () => {
    mocks.apiRequest.mockResolvedValue({
      ...page,
      trainers: [omar],
      ranking: [],
      can: { ...page.can, copy: false },
    });
    const screen = await show(<TrainerTargetsPage isArabic />);
    expect(screen.textContent).toContain("لا أهداف لهذا الشهر");
    await act(async () => root?.unmount());
    mocks.apiRequest.mockRejectedValue(
      new ApiError("You cannot open the trainers' targets", 403),
    );
    const refused = await show(<TrainerTargetsPage isArabic />);
    expect(refused.querySelector('[role="alert"]')?.textContent).toContain(
      "أهداف المدربين ليست في صلاحياتك.",
    );
  });

  it("shows a card in the trainer's workspace only with a target, and six months in the trainer's file", async () => {
    mocks.apiRequest.mockResolvedValue({ ...ownPage, mine: omar });
    const without = await show(<TrainerTargetGlance isArabic />);
    expect(without.childElementCount).toBe(0);
    await act(async () => root?.unmount());
    mocks.apiRequest.mockResolvedValue(ownPage);
    const glance = await show(<TrainerTargetGlance isArabic />);
    expect(glance.querySelector("a")?.getAttribute("href")).toBe(
      "#/hr/trainer-targets",
    );
    await act(async () => root?.unmount());
    mocks.apiRequest.mockResolvedValue(history);
    const file = await show(
      <TrainerTargetsInFile branchId="b1" isArabic trainerId="u2" />,
    );
    expect(
      file.querySelector('section[aria-label="أهداف المدرب"]'),
    ).not.toBeNull();
    await act(async () => root?.unmount());
    // Another trainer's file stays closed to a trainer.
    mocks.can.mockImplementation((code: string) => code.endsWith(".own"));
    const closed = await show(
      <TrainerTargetsInFile branchId="b1" isArabic trainerId="u2" />,
    );
    expect(closed.childElementCount).toBe(0);
  });

  it("reads numbers, words and refusals", () => {
    expect(readWhole("٨٠", 2000)).toBe(80);
    expect(readWhole("70 %", 100)).toBe(70);
    expect(readWhole("", 100)).toBeNull();
    expect(readWhole("0", 100)).toBeUndefined();
    expect(readWhole("101", 100)).toBeUndefined();
    expect(readWhole("7.5", 100)).toBeUndefined();
    expect(sessionsText(1, true)).toBe("جلسة واحدة");
    expect(sessionsText(2, true)).toBe("جلستان");
    expect(sessionsText(5, true)).toMatch(/جلسات$/);
    expect(sessionsText(80, true)).toMatch(/جلسة$/);
    expect(goalText({ sessions: 80, renewalPercent: null }, false)).toBe(
      "80 sessions",
    );
    expect(
      renewalText(
        { sessions: 0, ended: 10, renewed: 6, renewalShare: 60 },
        false,
      ),
    ).toBe("6 of 10 renewed");
    expect(
      trainerTargetError(
        new ApiError("Nobody writes their own target", 403),
        true,
        "",
      ),
    ).toBe("لا يكتب أحد هدفه بنفسه.");
  });

  it("writes the bonus to the file only for whoever sees bonuses", () => {
    const all = trainerTargetsCsv(page, false);
    expect(all).toContain("Bonus");
    expect(all).toContain("500.00");
    const without = trainerTargetsCsv(
      { ...page, can: { ...page.can, seeBonuses: false } },
      false,
    );
    expect(without).not.toContain("Bonus");
    expect(without).not.toContain("500.00");
  });
});
