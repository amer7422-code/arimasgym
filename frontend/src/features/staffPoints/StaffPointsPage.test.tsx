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
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.confirm,
  askText: vi.fn(),
}));

import { ApiError } from "../../api/client";
import PointsCard from "./PointsCard";
import StaffPointsPage from "./StaffPointsPage";
import {
  pointsCsv,
  pointsError,
  pointsText,
  workText,
  type PointsHistory,
  type PointsOfMonth,
  type PointsRow,
  type StaffPoints,
} from "./staffPointsShared";

const ofMonth = (total: number): PointsOfMonth => ({
  work: {
    onTimeDays: 18,
    attended: 20,
    tasks: 4,
    missedTasks: 1,
    targets: 1,
    reviewed: true,
  },
  parts: { onTimeDay: 36, task: 12, target: 30, review: 20 },
  given: 5,
  total,
  badges: ["CARE"],
  awards: [
    {
      id: "w1",
      badge: "CARE",
      points: 5,
      reason: "اعتنى بعضو جديد",
      givenAt: "2027-01-02T08:00:00.000Z",
      givenBy: { id: "u9", name: "مدير الفرع" },
      canCancel: true,
    },
  ],
});
const row = (
  id: string,
  fullName: string,
  rank: number,
  total: number,
  own = false,
): PointsRow => ({
  ...ofMonth(total),
  employee: {
    employeeProfileId: id,
    employeeNo: rank,
    fullName,
    userId: null,
    hasPhoto: false,
    title: null,
  },
  rank,
  own,
});
const sara = row("e1", "سارة", 1, 103, true);
const omar = row("e2", "عمر", 2, 40);
const team: StaffPoints = {
  branchId: "b1",
  branchName: "فرع الرياض",
  month: "2027-01",
  today: "2027-01-15",
  over: false,
  values: { onTimeDay: 2, task: 3, target: 30, review: 25 },
  mine: sara,
  people: [sara, omar],
  places: [],
  can: { seeAll: true, give: true, rules: true },
};
const history: PointsHistory = {
  branchId: "b1",
  employeeProfileId: "e1",
  fullName: "سارة",
  months: [
    { month: "2026-12", active: true, ...ofMonth(90) },
    { month: "2027-01", active: true, ...ofMonth(103) },
  ],
};

let host: HTMLDivElement;
let root: Root;
const settle = () => act(async () => Promise.resolve());
async function draw(element: ReactElement) {
  await act(async () => {
    root.render(element);
    await Promise.resolve();
  });
  await settle();
}
const button = (name: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll("button")].find((one) =>
    one.textContent?.includes(name),
  );
  if (!found) throw new Error(`no button ${name}`);
  return found;
};
const click = async (name: string) => {
  await act(async () => {
    button(name).click();
    await Promise.resolve();
  });
  await settle();
};
function fill(
  field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
) {
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value",
  )?.set?.call(field, value);
  const kind = field instanceof HTMLSelectElement ? "change" : "input";
  field.dispatchEvent(new Event(kind, { bubbles: true }));
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  mocks.hidden.list = "";
  mocks.can.mockReturnValue(true);
  mocks.apiRequest.mockImplementation(async (path: string) =>
    path.startsWith("/hr/points/one") ? history : team,
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("POINTS-01 words", () => {
  it("counts points as Arabic does", () => {
    expect([1, 2, 5, 11].map((count) => pointsText(count, true))).toEqual([
      "نقطة واحدة",
      "نقطتان",
      "5 نقاط",
      "11 نقطة",
    ]);
    expect(pointsText(1, false)).toBe("1 point");
  });

  it("says a refusal in the reader's language", () => {
    const refusal = new ApiError(
      "They already have this badge this month",
      409,
    );
    expect(pointsError(refusal, true, "x")).toContain(
      "لديه هذه الشارة في هذا الشهر",
    );
    expect(pointsError(refusal, false, "x")).toBe(refusal.message);
  });

  it("says that nobody came yet instead of 0 of 0", () => {
    const quiet = { ...sara.work, onTimeDays: 0, attended: 0 };
    expect(workText({ ...sara, work: quiet }, "onTimeDay", true)).toBe(
      "لا أيام حضور",
    );
    expect(workText(sara, "onTimeDay", false)).toBe("18 of 20");
  });

  it("writes one line for each employee in the file", () => {
    const lines = pointsCsv(team, false).trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("103");
    expect(lines[1]).toContain("Care for members");
  });
});

describe("POINTS-01 page", () => {
  it("shows the team with the places, and where somebody's points came from", async () => {
    await draw(<StaffPointsPage isArabic />);
    expect(host.textContent).toContain("النقاط والشارات");
    expect(host.textContent).toContain("عمر");
    await click("التفاصيل");
    const window = document.querySelector('[role="dialog"]');
    expect(window?.textContent).toContain("اعتنى بعضو جديد");
    expect(window?.textContent).toContain("أيام في الموعد");
  });

  it("offers the owner to start the points while they are off, and tells the others who does", async () => {
    mocks.apiRequest.mockResolvedValue({
      ...team,
      values: null,
      mine: null,
      people: [],
      can: { ...team.can, give: false },
    });
    await draw(<StaffPointsPage isArabic />);
    expect(button("تشغيل النقاط")).toBeTruthy();
    mocks.apiRequest.mockResolvedValue({
      ...team,
      month: "2027-01",
      values: null,
      mine: null,
      people: [],
      can: { seeAll: false, give: false, rules: false },
    });
    await draw(<StaffPointsPage isArabic key="staff" />);
    expect(host.textContent).toContain("عندما يشغلها مالك النادي");
  });

  it("asks who and why before a badge is given, and never offers oneself", async () => {
    await draw(<StaffPointsPage isArabic />);
    await click("منح شارة");
    const window = document.querySelector('[role="dialog"]') as HTMLElement;
    const [who] = window.querySelectorAll("select");
    expect([...(who?.options ?? [])].map((one) => one.text)).toEqual([
      "اختر…",
      "عمر",
    ]);
    const submit = window.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    );
    await act(async () => submit?.click());
    expect(window.textContent).toContain("اختر الموظف.");
    expect(
      mocks.apiRequest.mock.calls.some(([, options]) => options?.method),
    ).toBe(false);

    const reason = window.querySelector("textarea");
    await act(async () => {
      if (who) fill(who, "e2");
      if (reason) fill(reason, "  ساعد زميله ");
    });
    await act(async () => {
      submit?.click();
      await Promise.resolve();
    });
    expect(mocks.apiRequest).toHaveBeenCalledWith("/hr/points/awards", {
      method: "POST",
      body: {
        branchId: "b1",
        employeeProfileId: "e2",
        badge: "TEAMWORK",
        points: 5,
        reason: "ساعد زميله",
      },
    });
  });

  it("takes a badge back only after a yes", async () => {
    mocks.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await draw(<StaffPointsPage isArabic />);
    await click("نقاطي");
    await click("سحب الشارة");
    expect(mocks.notify).not.toHaveBeenCalled();
    await click("سحب الشارة");
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/hr/points/awards/w1/cancel",
      { method: "POST" },
    );
  });

  it("shows an employee the ranking without what the points came from", async () => {
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path.startsWith("/hr/points/one")
        ? history
        : {
            ...team,
            people: [],
            places: [sara, omar].map((one) => ({
              rank: one.rank,
              employeeProfileId: one.employee.employeeProfileId,
              fullName: one.employee.fullName,
              total: one.total,
              badges: one.badges,
            })),
            can: { seeAll: false, give: false, rules: false },
          },
    );
    await draw(<StaffPointsPage isArabic />);
    await click("الترتيب");
    expect(host.textContent).toContain("سارة (أنت)");
    expect(host.textContent).not.toContain("منح شارة");
  });

  it("opens the months before on the month that is shown", async () => {
    mocks.apiRequest.mockImplementation(async (path: string) =>
      path.startsWith("/hr/points/one")
        ? history
        : path.includes("month=2026-12")
          ? { ...team, month: "2026-12", over: true }
          : team,
    );
    const read = () =>
      document.querySelector('[role="slider"]')?.getAttribute("aria-valuetext");
    await draw(<StaffPointsPage isArabic />);
    await click("نقاطي");
    expect(read()).toContain("103");
    await act(async () => {
      host
        .querySelector<HTMLButtonElement>('button[aria-label="الشهر السابق"]')
        ?.click();
      await Promise.resolve();
    });
    await settle();
    await settle();
    expect(read()).toContain("90");
  });

  it("leaves out the badges when the settings hide them", async () => {
    mocks.hidden.list = "badges give";
    await draw(<StaffPointsPage isArabic />);
    expect(host.textContent).not.toContain("عناية بالعملاء");
    expect(host.textContent).not.toContain("منح شارة");
  });
});

describe("POINTS-01 card", () => {
  it("shows the running month and the one before, and nothing while the points are off", async () => {
    await draw(<PointsCard isArabic />);
    expect(host.textContent).toContain("نقاطي وشاراتي");
    expect(host.textContent).toContain("يناير");
    mocks.apiRequest.mockResolvedValue({
      ...history,
      months: history.months.map((one) => ({ ...one, active: false })),
    });
    await draw(<PointsCard isArabic key="off" />);
    expect(host.textContent).toBe("");
  });
});
