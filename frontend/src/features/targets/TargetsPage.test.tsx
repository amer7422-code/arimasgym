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
import EmployeeTarget from "./EmployeeTarget";
import TargetGlance from "./TargetGlance";
import TargetsPage from "./TargetsPage";
import {
  branchWords,
  daysText,
  readAmount,
  shiftMonth,
  statusWords,
  targetError,
  targetsCsv,
  type TargetHistory,
  type TargetRow,
  type Targets,
} from "./targetsShared";

const row = (
  id: string | null,
  name: string | null,
  target: string | null,
  sold: string,
  progress: TargetRow["progress"],
): TargetRow => ({
  seller: id === null ? null : { id, name },
  sells: true,
  target: target
    ? {
        id: `t-${id ?? "branch"}`,
        amount: target,
        counts: "ALL",
        bonus: null,
        note: null,
        updatedAt: "2026-12-02T08:00:00.000Z",
      }
    : null,
  currency: "SDG",
  sold: {
    total: sold,
    counted: sold,
    subscriptions: { amount: sold, count: 1 },
    shop: { amount: "0.00", count: 0 },
    services: { amount: "0.00", count: 0 },
    others: [],
  },
  progress,
  bonus: null,
  previous: { target: "8000.00", sold: "7500.00" },
});
const behind = (percent: number, remaining: string): TargetRow["progress"] => ({
  status: "BEHIND",
  percent,
  remaining,
  expected: "16000.00",
  perDay: "1833.34",
});
const branch = row(null, "فرع الرياض", "20000.00", "9000.00", behind(45, "11000.00"));
const sara = row("u1", "سارة", "9000.00", "9000.00", {
  status: "REACHED",
  percent: 100,
  remaining: "0.00",
  expected: "7000.00",
  perDay: null,
});
const huda = row("u2", "هدى", null, "0.00", null);
const page: Targets = {
  branchId: "b1",
  branchName: "فرع الرياض",
  currency: "SDG",
  month: "2026-12",
  today: "2026-12-26",
  daysInMonth: 31,
  daysLeft: 6,
  branch,
  mine: sara,
  sellers: [sara, huda],
  sellersTarget: "9000.00",
  can: { manage: true, copy: true, seeSellers: true, seeBonuses: true },
};
const history: TargetHistory = {
  branchId: "b1",
  sellerId: null,
  months: ["2026-10", "2026-11", "2026-12"].map((month, index) => ({
    month,
    currency: "SDG",
    target: index === 0 ? null : "8000.00",
    counts: "ALL",
    sold: `${(index + 1) * 3000}.00`,
    percent: index === 0 ? null : 75,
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
const button = (text: string) => {
  const found = [...document.querySelectorAll("button")].find((one) =>
    (one.textContent ?? "").includes(text),
  );
  if (!found) throw new Error(`no button: ${text}`);
  return found;
};
const press = (text: string) =>
  act(async () => {
    button(text).click();
  });
async function type(name: string, value: string) {
  const field = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (!field) throw new Error(`no field: ${name}`);
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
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
  mocks.apiRequest.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith("/targets/history")) return history;
    if (url === "/targets/copy") return { copied: 2, skipped: 0 };
    return page;
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("TARGETS-01 sales targets page", () => {
  it("shows the branch's target, each seller's, and who has none", async () => {
    const text = (await show(<TargetsPage isArabic />)).textContent ?? "";
    expect(text).toContain("هدف فرع الرياض");
    expect(text).not.toContain("فرع فرع");
    expect(text).toContain("20,000.00");
    expect(text).toContain("11,000.00");
    expect(text).toContain("بقي 6 أيام");
    expect(text).toContain("المطلوب كل يوم");
    expect(text).toContain("تحقق الهدف");
    expect(text).toContain("بلا هدف");
    // Whoever sees the whole list finds their own line in it, once.
    expect(text).not.toContain("هدفي");
    expect(text).toContain("تحقق الهدف في 0 من 1");
  });

  it("shows a seller their own target and nobody else's", async () => {
    mocks.can.mockImplementation((code: string) => code === "target.own");
    mocks.apiRequest.mockImplementation(async (url: string) =>
      url.startsWith("/targets/history")
        ? history
        : {
            ...page,
            branch: null,
            sellers: [],
            sellersTarget: null,
            can: {
              manage: false,
              copy: false,
              seeSellers: false,
              seeBonuses: false,
            },
          },
    );
    const container = await show(<TargetsPage isArabic />);
    expect(container.textContent).toContain("هدفي");
    expect(container.textContent).not.toContain("هدف فرع الرياض");
    expect(container.querySelector("table")).toBeNull();
    for (const words of ["تحديد الأهداف", "نسخ أهداف", "مقارنة البائعين", "تنزيل"])
      expect(container.textContent).not.toContain(words);
    expect(
      mocks.apiRequest.mock.calls.some(([url]) =>
        (url as string).includes("sellerId=u1"),
      ),
    ).toBe(true);
    // Targets of the months to come are for whoever writes them.
    const next = container.querySelector<HTMLButtonElement>(
      'button[aria-label="الشهر التالي"]',
    );
    expect(next?.disabled).toBe(true);
  });

  it("shows no rows of zeros for a month with no target and no sale", async () => {
    const empty = (one: typeof branch) => ({
      ...one,
      target: null,
      progress: null,
      sold: { ...one.sold, total: "0.00", counted: "0.00" },
    });
    mocks.apiRequest.mockImplementation(async (url: string) =>
      url.startsWith("/targets/history")
        ? history
        : {
            ...page,
            branch: empty(branch),
            sellers: [empty(sara), empty(huda)],
            sellersTarget: "0.00",
          },
    );
    const container = await show(<TargetsPage isArabic />);
    expect(container.textContent).toContain("لا أهداف لهذا الشهر");
    expect(container.textContent).not.toContain("هدف فرع الرياض");
    expect(container.querySelector("table")).toBeNull();
  });

  it("sends only the targets that changed, and takes a comma", async () => {
    await show(<TargetsPage isArabic />);
    await press("تحديد الأهداف");
    expect(document.body.textContent).toContain("أهداف البائعين معاً");
    await type("amount-u2", "12,500");
    await type("amount-u1", "");
    await press("حفظ الأهداف");
    expect(sent()).toEqual([
      {
        url: "/targets",
        method: "PUT",
        body: {
          branchId: "b1",
          month: "2026-12",
          targets: [
            { sellerId: "u1", amount: null },
            {
              sellerId: "u2",
              amount: "12500",
              counts: "ALL",
              bonus: null,
              note: null,
            },
          ],
        },
      },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("does not send an amount it cannot read, and says a refusal in Arabic", async () => {
    await show(<TargetsPage isArabic />);
    await press("تحديد الأهداف");
    await type("amount-u2", "كثير");
    await press("حفظ الأهداف");
    expect(sent()).toEqual([]);
    expect(document.body.textContent).toContain("اكتب مبلغاً أكبر من صفر");

    await type("amount-u2", "100");
    mocks.apiRequest.mockRejectedValueOnce(
      new ApiError("The month is over, so its targets stay", 400),
    );
    await press("حفظ الأهداف");
    expect(document.body.textContent).toContain("انتهى هذا الشهر");
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("moves between months, copies the month before and opens a seller's months", async () => {
    const container = await show(<TargetsPage isArabic />);
    await press("نسخ أهداف الشهر السابق");
    expect(sent()[0]).toMatchObject({
      url: "/targets/copy",
      method: "POST",
      body: { branchId: "b1", month: "2026-12" },
    });
    expect(mocks.notify).toHaveBeenCalledWith("نُسخ من الشهر السابق: 2.", {
      tone: "success",
    });
    await press("الأشهر السابقة");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "سارة",
    );
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="الشهر السابق"]')
        ?.click();
    });
    expect(
      mocks.apiRequest.mock.calls.some(([url]) =>
        (url as string).includes("month=2026-11"),
      ),
    ).toBe(true);
  });

  it("leaves out what the settings hide", async () => {
    mocks.hidden.list = "pace history withoutTarget copy export parts";
    const text = (await show(<TargetsPage isArabic />)).textContent ?? "";
    for (const words of [
      "المطلوب كل يوم",
      "الأشهر السابقة",
      "هدى",
      "نسخ أهداف",
      "تنزيل",
      "أقل من المتوقع",
    ])
      expect(text).not.toContain(words);
    expect(text).toContain("الشهر جارٍ");
  });
});

describe("SALES-TEAM-01 a bonus for reaching the target", () => {
  const paid = (one: TargetRow): TargetRow => ({
    ...one,
    target: one.target && { ...one.target, bonus: "500.00" },
    bonus: { state: "RUNNING", noEmployeeFile: false },
  });

  it("writes one for a seller, never for the branch or for oneself", async () => {
    await show(<TargetsPage isArabic />);
    await press("تحديد الأهداف");
    expect(document.querySelector('[name="bonus-u2"]')).not.toBeNull();
    expect(document.querySelector('[name="bonus-u1"]')).toBeNull();
    expect(document.querySelector('[name="bonus-branch"]')).toBeNull();

    // A bonus with no target asks for nothing that can be reached.
    await type("bonus-u2", "750");
    await press("حفظ الأهداف");
    expect(sent()).toEqual([]);
    await type("amount-u2", "12000");
    await press("حفظ الأهداف");
    expect(sent()[0]?.body).toMatchObject({
      targets: [{ sellerId: "u2", amount: "12000", bonus: "750" }],
    });
  });

  it("locks one's own target once it carries a bonus", async () => {
    mocks.apiRequest.mockImplementation(async (url: string) =>
      url.startsWith("/targets/history")
        ? history
        : { ...page, sellers: [paid(sara), huda] },
    );
    await show(<TargetsPage isArabic />);
    await press("تحديد الأهداف");
    expect(
      document.querySelector<HTMLInputElement>('[name="amount-u1"]')?.disabled,
    ).toBe(true);
  });

  it("tells a seller the amount and where it stands", async () => {
    mocks.can.mockImplementation((code: string) => code === "target.own");
    mocks.apiRequest.mockImplementation(async (url: string) =>
      url.startsWith("/targets/history")
        ? history
        : {
            ...page,
            branch: null,
            mine: paid(sara),
            sellers: [],
            sellersTarget: null,
            can: {
              manage: false,
              copy: false,
              seeSellers: false,
              seeBonuses: false,
            },
          },
    );
    const text = (await show(<TargetsPage isArabic />)).textContent ?? "";
    expect(text).toContain("500.00");
    expect(text).toContain("تُحسم بعد انتهاء الشهر");
  });
});

describe("TARGETS-01 on other screens", () => {
  it("shows one's own and the branch's target on the dashboard, once there is one", async () => {
    const container = await show(<TargetGlance isArabic />);
    const links = [...container.querySelectorAll("a")];
    expect(links.map((one) => one.getAttribute("href"))).toEqual([
      "#/targets",
      "#/targets",
    ]);
    expect(container.textContent).toContain("هدفي هذا الشهر");
    expect(container.textContent).toContain("11,000.00");
  });

  it("stays away without a target, without the permission, or when switched off", async () => {
    mocks.apiRequest.mockResolvedValue({
      ...page,
      branch: { ...branch, target: null, progress: null },
      mine: null,
    });
    expect((await show(<TargetGlance isArabic />)).innerHTML).toBe("");
    mocks.apiRequest.mockClear();
    mocks.can.mockReturnValue(false);
    expect((await show(<TargetGlance isArabic />)).innerHTML).toBe("");
    mocks.can.mockReturnValue(true);
    mocks.hidden.list = "dashboardCard employeeFile";
    expect((await show(<TargetGlance isArabic />)).innerHTML).toBe("");
    expect(
      (await show(<EmployeeTarget isArabic userId="u2" />)).innerHTML,
    ).toBe("");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("shows a seller's months in their file", async () => {
    const container = await show(<EmployeeTarget isArabic userId="u2" />);
    expect(container.textContent).toContain("المبيعات والأهداف في هذا الفرع");
    expect(mocks.apiRequest.mock.calls[0]?.[0]).toContain("sellerId=u2");
  });
});

describe("TARGETS-01 words and sums", () => {
  it("reads what a person types as an amount", () => {
    expect(readAmount("10,000")).toBe("10000");
    expect(readAmount(" ١٢٬٥٠٠٫٥ ")).toBe("12500.5");
    expect(readAmount("0")).toBeNull();
    expect(readAmount("-5")).toBeNull();
    expect(readAmount("1.234")).toBeNull();
    expect(readAmount("")).toBeNull();
  });

  it("says days, months, branches and states plainly", () => {
    expect([1, 2, 6, 11].map((days) => daysText(days, true))).toEqual([
      "اليوم آخر يوم",
      "بقي يومان",
      "بقي 6 أيام",
      "بقي 11 يوماً",
    ]);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(branchWords("فرع الرياض", true)).toBe("فرع الرياض");
    expect(branchWords("الرياض", true)).toBe("فرع الرياض");
    expect(statusWords("BEHIND", false).key).toBe("IN_PROGRESS");
    expect(statusWords("REACHED", false).key).toBe("REACHED");
    expect(targetError(new ApiError("Something new", 400), true, "x")).toBe(
      "Something new",
    );
  });

  it("writes the branch first in the file, then each seller", () => {
    const lines = targetsCsv(page, true).trim().split(/\r?\n/);
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("فرع الرياض");
    expect(lines[1]).toContain("20000.00");
    expect(lines[2]).toContain("سارة");
  });
});
