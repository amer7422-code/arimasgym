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
    user: { id: "owner" },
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
import CommissionsPage from "./CommissionsPage";
import {
  commissionError,
  commissionsCsv,
  rateWords,
  readPercent,
  readSessionAmount,
  type CommissionDetail,
  type CommissionPerson,
  type CommissionRates,
  type Commissions,
  type NoPayslipReason,
  type RatesView,
} from "./commissionsShared";

const rates: RatesView = {
  active: true,
  subscriptions: "10.00",
  renewals: null,
  shop: "2.50",
  services: "0.00",
  sessionAmount: "50.00",
  currency: "SDG",
};
const person = (
  id: string,
  name: string,
  total: string,
  waitingFor: NoPayslipReason | null = null,
): CommissionPerson => ({
  user: { id, name },
  totals: [
    {
      currency: "SDG",
      total,
      kinds: {
        SUBSCRIPTION: total,
        RENEWAL: "0.00",
        SHOP: "0.00",
        SERVICE: "0.00",
        SESSION: "0.00",
      },
      states: {
        WAITING: waitingFor ? total : "0.00",
        DRAFT: waitingFor ? "0.00" : total,
        APPROVED: "0.00",
        WAIVED: "0.00",
      },
    },
  ],
  waitingFor,
  rates: { ...rates, own: false },
});
const sara = person("u1", "سارة", "12000.00");
const huda = person("u2", "هدى", "450.00", "NO_EMPLOYEE_FILE");
const all: Commissions = {
  branchId: "b1",
  branchName: "فرع الرياض",
  currency: "SDG",
  month: "2027-02",
  today: "2027-02-10",
  startsOn: "2027-01",
  active: true,
  mine: null,
  people: [sara, huda],
  totals: person("all", "", "12450.00").totals,
  can: { seeAll: true, manage: true },
};
const own: Commissions = {
  ...all,
  mine: huda,
  people: [],
  totals: [],
  can: { seeAll: false, manage: false },
};
const detail: CommissionDetail = {
  branchId: "b1",
  userId: "u1",
  month: "2027-02",
  rows: [
    {
      source: "RELEASE",
      sourceId: "a1",
      kind: "SUBSCRIPTION",
      date: "2027-02-08",
      title: "INV-7",
      member: "عضو مثال",
      base: "-3000.00",
      rate: "10.00",
      amount: "-300.00",
      currency: "SDG",
      state: "DRAFT",
    },
  ],
  count: 1,
  truncated: false,
};
const saved: CommissionRates = {
  branchId: "b1",
  currency: "SDG",
  month: "2027-02",
  firstMonth: "2027-02",
  lastMonth: "2028-02",
  branch: { ...rates, fromMonth: "2027-01" },
  people: [
    { user: { id: "u1", name: "سارة" }, earns: true, rates: null },
    {
      user: { id: "u2", name: "هدى" },
      earns: true,
      rates: { ...rates, subscriptions: "15.00", fromMonth: "2027-01" },
    },
    { user: { id: "owner", name: "المالك" }, earns: true, rates: null },
  ],
  later: [],
  renewalsMarked: false,
};

type Init = { method?: string; body?: unknown };
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));

let data: Commissions = all;
let root: Root | null = null;
async function show(screen: ReactElement): Promise<string> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(screen));
  return text();
}
const text = () => document.body.textContent ?? "";
const button = (words: string) =>
  [...document.querySelectorAll("button")].find((one) =>
    (one.textContent ?? "").includes(words),
  );
const press = (words: string) =>
  act(async () => {
    const found = button(words);
    if (!found) throw new Error(`no button: ${words}`);
    found.click();
  });
async function write(name: string, value: string) {
  const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[name="${name}"]`,
  );
  if (!field) throw new Error(`no field: ${name}`);
  const isSelect = field instanceof HTMLSelectElement;
  const setter = Object.getOwnPropertyDescriptor(
    isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(field, value);
    field.dispatchEvent(
      new Event(isSelect ? "change" : "input", { bubbles: true }),
    );
  });
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  data = all;
  mocks.hidden.list = "";
  mocks.can.mockReset().mockReturnValue(true);
  mocks.notify.mockReset();
  mocks.apiRequest.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith("/commissions/detail")) return detail;
    if (url.startsWith("/commissions/rates")) return saved;
    return data;
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("COMM-01 commissions page", () => {
  it("shows everybody's month, and who will not be paid until something is done", async () => {
    const shown = await show(<CommissionsPage isArabic />);
    expect(shown).toContain("12,450.00");
    expect(shown).toContain("12,000.00");
    expect(shown).toContain("عمولات لن تُدفع حتى تكمل شيئاً");
    expect(shown).toContain("لا يوجد ملف موظف");
    expect(shown).not.toContain("عمولتي");
    await press("التفاصيل");
    expect(text()).toContain("INV-7");
    expect(text()).toContain("إلغاء أو إشعار دائن");
    expect(text()).toContain("300.00");
  });

  it("shows a seller their own only, with their rates and no button to change them", async () => {
    data = own;
    const shown = await show(<CommissionsPage isArabic />);
    expect(shown).toContain("عمولتي");
    expect(shown).toContain("450.00");
    expect(shown).toContain("الاشتراكات 10%");
    expect(shown).not.toContain("سارة");
    expect(button("نسب العمولة")).toBeUndefined();
    expect(button("تنزيل")).toBeUndefined();
  });

  it("says it has not started, and opens the rates for the owner", async () => {
    data = {
      ...all,
      startsOn: null,
      active: false,
      people: [],
      totals: [],
    };
    expect(await show(<CommissionsPage isArabic />)).toContain(
      "لم تبدأ العمولات",
    );
    await press("تحديد النسب");
    expect(
      document.querySelector('[name="subscriptions-branch"]'),
    ).toBeTruthy();
  });

  it("hides what the settings hide", async () => {
    mocks.hidden.list = "rates export details waiting states kinds";
    const shown = await show(<CommissionsPage isArabic />);
    for (const words of ["نسب العمولة", "تنزيل", "التفاصيل"])
      expect(button(words)).toBeUndefined();
    expect(shown).not.toContain("عمولات لن تُدفع حتى تكمل شيئاً");
    expect(shown).not.toContain("في كشف راتب لم يُعتمد");
    expect(shown).toContain("12,000.00");
  });

  it("saves the branch's rates and one person's, and refuses a percentage above 100", async () => {
    await show(<CommissionsPage isArabic />);
    await press("نسب العمولة");
    // Nobody writes an exception for themselves.
    const names = [
      ...document.querySelectorAll('[name="add-person"] option'),
    ].map((one) => one.textContent);
    expect(names).toContain("سارة");
    expect(names).not.toContain("المالك");

    await write("subscriptions-branch", "120");
    await press("حفظ النسب");
    expect(text()).toContain("رقم من 0 إلى 100.");
    expect(document.activeElement?.getAttribute("name")).toBe(
      "subscriptions-branch",
    );
    expect(sent()).toEqual([]);

    await write("subscriptions-branch", "١٢٫٥");
    await write("add-person", "u1");
    await write("subscriptions-u1", "20");
    await press("العودة إلى نسب الفرع");
    await press("حفظ النسب");
    const none = {
      renewals: null,
      shop: null,
      services: null,
      sessionAmount: null,
    };
    expect(sent()).toEqual([
      {
        url: "/commissions/rates",
        method: "PUT",
        body: {
          branchId: "b1",
          month: "2027-02",
          branch: {
            active: true,
            subscriptions: "12.5",
            renewals: null,
            shop: "2.5",
            services: "0",
            sessionAmount: "50",
          },
          people: [
            { userId: "u1", active: true, ...none, subscriptions: "20" },
            { userId: "u2", active: true, ...none, subscriptions: null },
          ],
        },
      },
    ]);
    expect(mocks.notify).toHaveBeenCalled();
  });
});

describe("COMM-01 the words and the figures", () => {
  it("reads what is typed, in either digits", () => {
    expect(readPercent("")).toBeNull();
    expect(readPercent(" ٧٫٢٥٪ ")).toBe("7.25");
    expect(readPercent("005")).toBe("5");
    expect(readPercent("100")).toBe("100");
    expect(readPercent("100.5")).toBeUndefined();
    expect(readPercent("-1")).toBeUndefined();
    expect(readSessionAmount("1,500.50")).toBe("1500.50");
    expect(readSessionAmount("خمسون")).toBeUndefined();
  });

  it("names only the rates that pay", () => {
    expect(rateWords(rates, false).map((one) => one.key)).toEqual([
      "SUBSCRIPTION",
      "SHOP",
      "SESSION",
    ]);
    expect(rateWords(rates, false)[1]?.text).toBe("Shop 2.5%");
  });

  it("writes one line for each person in the file, and says refusals in Arabic", () => {
    const file = commissionsCsv(all, false);
    expect(file.trim().split("\n")).toHaveLength(3);
    expect(file).toContain("12000.00");
    expect(
      commissionError(
        new ApiError("Nobody sets their own commission", 403),
        true,
        "",
      ),
    ).toBe("لا يكتب أحد عمولته بنفسه.");
    expect(commissionError("?", true, "تعذر الحفظ.")).toBe("تعذر الحفظ.");
  });
});
