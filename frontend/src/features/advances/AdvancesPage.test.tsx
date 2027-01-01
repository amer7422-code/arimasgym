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
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));

import { ApiError } from "../../api/client";
import AdvanceSettingsPanel from "../settings/AdvanceSettingsPanel";
import AdvancesPage from "./AdvancesPage";
import {
  advanceError,
  payslipText,
  type Advance,
  type AdvanceOptions,
  type AdvancePage,
  type MyAdvancesData,
} from "./advancesShared";
import MyAdvances from "./MyAdvances";

const none = {
  approve: false,
  reject: false,
  withdraw: false,
  pay: false,
  return: false,
};
const advance = (over: Partial<Advance> = {}): Advance => ({
  id: "a1",
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  employee: { id: "e1", name: "سارة" },
  month: "2027-02",
  amount: "1500.00",
  currency: "SDG",
  reason: "مصاريف دراسة",
  status: "PENDING",
  expired: false,
  requestedBy: { id: "u1", name: "سارة" },
  requestedAt: "2027-02-05T10:00:00.000Z",
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  method: null,
  reference: null,
  paidBy: null,
  paidAt: null,
  returnMethod: null,
  returnReason: null,
  returnedBy: null,
  returnedAt: null,
  payslip: null,
  actions: none,
  ...over,
});
const waiting = advance({ actions: { ...none, approve: true, reject: true } });
const toPay = advance({
  id: "a2",
  employee: { id: "e2", name: "هدى" },
  status: "APPROVED",
  actions: { ...none, pay: true },
});
const page: AdvancePage = {
  items: [waiting, toPay],
  total: 2,
  page: 1,
  pageSize: 25,
  currency: "SDG",
  waiting: { count: 1, amount: "1500.00" },
  toPay: { count: 1, amount: "1500.00" },
  paid: { count: 0, amount: "0.00" },
  owed: { count: 3, amount: "42000.00" },
};
const rules: AdvanceOptions = {
  branchId: "b1",
  currency: "SDG",
  enabled: true,
  maxPercent: "30",
  maxPerMonth: 1,
  fromDay: 1,
  untilDay: 31,
  staffMayAsk: true,
  reasonRequired: false,
  referenceRequired: true,
  today: "2027-02-10",
  drawerOpen: true,
  approves: true,
};
const mine: MyAdvancesData = {
  branch: { id: "b1", name: "الفرع الرئيسي", currency: "SDG" },
  month: "2027-02",
  enabled: true,
  staffMayAsk: true,
  reasonRequired: false,
  maxPercent: "30",
  maxPerMonth: 1,
  fromDay: 1,
  untilDay: 31,
  limit: "9000.00",
  available: "9000.00",
  problem: null,
  items: [],
};

let root: Root | null = null;
let options = rules;
let own = mine;
let failure: Error | null = null;

const text = () => document.body.textContent ?? "";
const button = (words: string) =>
  [...document.querySelectorAll("button")].find(
    (one) => one.textContent?.trim() === words,
  );
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => init?.method)
    .map(([url, init]) => [init.method, url, init.body]);
async function show(element: ReactElement): Promise<string> {
  const box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
  await act(async () => root?.render(element));
  return text();
}
async function press(words: string) {
  const found = button(words);
  if (!found) throw new Error(`no button ${words}`);
  await act(async () => found.click());
}
async function write(name: string, value: string) {
  const field = document.querySelector<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >(`[name="${name}"]`);
  if (!field) throw new Error(`no field ${name}`);
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value",
  )?.set;
  await act(async () => {
    setter?.call(field, value);
    field.dispatchEvent(
      new Event(field.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  options = rules;
  own = mine;
  failure = null;
  mocks.hidden.list = "";
  mocks.can.mockReset().mockReturnValue(true);
  mocks.notify.mockReset();
  mocks.askConfirm.mockReset().mockResolvedValue(true);
  mocks.askText.mockReset().mockResolvedValue("المبلغ كبير");
  mocks.apiRequest
    .mockReset()
    .mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method && failure) throw failure;
      if (url.startsWith("/advances/me") && !init?.method) return own;
      if (url.startsWith("/advances/options")) return options;
      if (url.startsWith("/advances/settings")) return rules;
      if (url.startsWith("/advances/people"))
        return [
          {
            employeeProfileId: "e1",
            name: "سارة",
            available: "9000.00",
            problem: null,
          },
          {
            employeeProfileId: "e2",
            name: "هدى",
            available: "0.00",
            problem: "TIMES",
          },
        ];
      return init?.method ? toPay : page;
    });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("ADV-01 advances page", () => {
  it("shows the branch's advances, what the staff owe, and only the steps each one allows", async () => {
    const shown = await show(<AdvancesPage isArabic />);
    expect(shown).toContain("42,000.00");
    expect(shown).toContain("سارة");
    expect(shown).toContain("بانتظار الموافقة");
    expect(shown).toContain("بانتظار الصرف");
    expect(button("صرف")).toBeTruthy();
    expect(button("أعادها الموظف")).toBeUndefined();

    await press("موافقة");
    await press("رفض");
    expect(sent()).toEqual([
      ["POST", "/advances/a1/approve", {}],
      ["POST", "/advances/a1/reject", { note: "المبلغ كبير" }],
    ]);
  });

  it("pays by transfer with a reference only, and never in cash without a drawer", async () => {
    options = { ...rules, drawerOpen: false };
    await show(<AdvancesPage isArabic />);
    await press("صرف");
    expect(text()).toContain("لا يوجد درج مفتوح الآن");
    expect(button("صرف السلفة")?.disabled).toBe(true);
    await write("method", "BANK_TRANSFER");
    await press("صرف السلفة");
    expect(text()).toContain("اكتب رقم مرجع التحويل أو المحفظة.");
    expect(sent()).toEqual([]);
    await write("reference", "TRX-9");
    await press("صرف السلفة");
    expect(sent()).toEqual([
      [
        "POST",
        "/advances/a2/pay",
        { method: "BANK_TRANSFER", reference: "TRX-9" },
      ],
    ]);
  });

  it("records one for somebody, and says who cannot take one now", async () => {
    await show(<AdvancesPage isArabic />);
    await press("تسجيل سلفة");
    await write("employeeProfileId", "e2");
    expect(text()).toContain("وصلت إلى العدد المسموح هذا الشهر: 1.");
    await write("employeeProfileId", "e1");
    expect(text()).toContain("تُعتمد فوراً وتنتظر الصرف");
    await write("amount", "9,000.01");
    await press("تسجيل السلفة");
    expect(document.querySelector('[name="amount"][aria-invalid]')).toBeTruthy();
    expect(sent()).toEqual([]);
    await write("amount", "٢٬٥٠٠");
    await press("تسجيل السلفة");
    expect(sent()).toEqual([
      [
        "POST",
        "/advances",
        { branchId: "b1", employeeProfileId: "e1", amount: "2500" },
      ],
    ]);
  });

  it("shows an employee their own only", async () => {
    mocks.can.mockImplementation((code: string) => code === "advance.own");
    const shown = await show(<AdvancesPage isArabic />);
    expect(shown).toContain("سلفتي");
    expect(shown).toContain("9,000.00");
    expect(shown).not.toContain("سارة");
    expect(button("تسجيل سلفة")).toBeUndefined();
    expect(mocks.apiRequest.mock.calls.map(([url]) => url)).toEqual([
      "/advances/me",
    ]);
  });

  it("says it is off, and hides what the settings hide", async () => {
    options = { ...rules, enabled: false };
    expect(await show(<AdvancesPage isArabic />)).toContain(
      "السلف متوقفة في هذا الفرع",
    );
    expect(button("تسجيل سلفة")).toBeUndefined();
    await act(async () => root?.unmount());
    document.body.innerHTML = "";

    options = rules;
    mocks.hidden.list = "record mine figures requested";
    const shown = await show(<AdvancesPage isArabic />);
    expect(shown).not.toContain("42,000.00");
    expect(shown).not.toContain("سلفتي");
    expect(button("تسجيل سلفة")).toBeUndefined();
    expect(shown).toContain("هدى");
  });
});

describe("ADV-01 my advances", () => {
  it("asks for one inside the limit, and keeps what was written when it fails", async () => {
    await show(<MyAdvances isArabic />);
    await press("طلب سلفة");
    failure = new ApiError("No more advances this month (settings)", 400);
    await write("amount", "500");
    await press("إرسال الطلب");
    expect(text()).toContain("وصل الموظف إلى العدد المسموح هذا الشهر.");
    failure = null;
    await press("إرسال الطلب");
    const calls = mocks.apiRequest.mock.calls.filter(
      ([, init]) => init?.method,
    );
    expect(calls).toHaveLength(2);
    // The same request keeps its key, so it is written once.
    const keys = calls.map(([, init]) => init?.headers);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toEqual(keys[0]);
    expect(mocks.notify).toHaveBeenCalled();
  });

  it("stays away from attendance until advances are on, and then shows where each one stands", async () => {
    own = { ...mine, enabled: false, problem: "OFF" };
    expect(await show(<MyAdvances compact isArabic />)).toBe("");
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    own = {
      ...mine,
      available: "7500.00",
      problem: "TIMES",
      items: [advance({ status: "PAID" })],
    };
    const shown = await show(<MyAdvances compact isArabic />);
    expect(shown).toContain("تُخصم من راتب فبراير 2027");
    expect(button("طلب سلفة")).toBeUndefined();
  });

  it("tells where a paid advance is taken from, and refusals in Arabic", () => {
    const paid = advance({
      status: "PAID",
      payslip: { month: "2027-03", approved: true },
    });
    expect(payslipText(paid, true)).toBe("خُصمت من راتب مارس 2027");
    expect(payslipText(advance(), true)).toBeNull();
    expect(
      advanceError(
        new ApiError("Nobody pays an advance to themselves", 403),
        true,
        "",
      ),
    ).toBe("لا أحد يصرف سلفة لنفسه.");
  });
});

describe("ADV-01 settings", () => {
  it("refuses a wrong percentage and days that go backwards, then saves", async () => {
    await show(<AdvanceSettingsPanel isArabic />);
    await write("maxPercent", "0");
    await press("حفظ");
    expect(text()).toContain("اكتب نسبة أكبر من 0 ولا تزيد على 100.");
    await write("maxPercent", "10");
    await write("fromDay", "20");
    await write("untilDay", "15");
    await press("حفظ");
    expect(text()).toContain("أول يوم يسبق آخر يوم أو يساويه.");
    expect(sent()).toEqual([]);
    await write("untilDay", "25");
    await press("حفظ");
    expect(sent()).toEqual([
      [
        "PUT",
        "/advances/settings",
        {
          branchId: "b1",
          enabled: true,
          maxPercent: "10",
          maxPerMonth: 1,
          fromDay: 20,
          untilDay: 25,
          staffMayAsk: true,
          reasonRequired: false,
          referenceRequired: true,
        },
      ],
    ]);
  });
});
