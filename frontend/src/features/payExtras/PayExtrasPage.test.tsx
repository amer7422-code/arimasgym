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
    user: { id: "manager" },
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
import PayExtraSettingsPanel from "../settings/PayExtraSettingsPanel";
import MyPayExtras from "./MyPayExtras";
import PayExtrasPage from "./PayExtrasPage";
import {
  ALLOWANCES_HASH,
  dayNightText,
  payExtraError,
  payslipText,
  type Allowance,
  type Allowances,
  type MyPayExtrasData,
  type Overtime,
  type OvertimeMonth,
  type PayExtraSettings,
} from "./payExtrasShared";

const day = (over: Partial<Overtime> = {}): Overtime => ({
  id: null,
  shiftId: "s1",
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  timeZone: "Africa/Khartoum",
  employee: { id: "e1", name: "سارة" },
  workDate: "2027-02-10",
  shiftName: "صباحية",
  from: "2027-02-10T16:00:00.000Z",
  to: "2027-02-10T18:00:00.000Z",
  state: "WAITING",
  minutes: 120,
  approvedMinutes: 0,
  dayMinutes: 60,
  nightMinutes: 60,
  dayPercent: "35",
  nightPercent: "70",
  decidedBy: null,
  decidedAt: null,
  note: null,
  changed: false,
  payslip: null,
  amount: null,
  actions: { decide: true, undo: false },
  ...over,
});
const approved = day({
  id: "o2",
  shiftId: "s2",
  employee: { id: "e2", name: "هدى" },
  state: "APPROVED",
  approvedMinutes: 90,
  dayMinutes: 60,
  nightMinutes: 30,
  decidedBy: { id: "manager", name: "أحمد" },
  payslip: { month: "2027-02", approved: false },
  amount: "12500.50",
  actions: { decide: false, undo: true },
});
const overtime: OvertimeMonth = {
  month: "2027-02",
  currency: "SDG",
  enabled: true,
  templatesWithOvertime: 1,
  items: [day(), approved],
  waiting: { count: 1, minutes: 120 },
  approved: { count: 1, minutes: 90 },
  rejected: { count: 0 },
  waitingBefore: 0,
};
const none = { approve: false, reject: false, withdraw: false, stop: false };
const allowance = (over: Partial<Allowance> = {}): Allowance => ({
  id: "a1",
  branchId: "b1",
  employee: { id: "e1", name: "سارة" },
  name: "بدل سكن",
  amount: "20000.00",
  currency: "SDG",
  startsMonth: "2027-02",
  endsMonth: null,
  status: "PENDING",
  state: "WAITING",
  requestedBy: { id: "u9", name: "منى" },
  requestedAt: "2027-02-01T10:00:00.000Z",
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  stoppedBy: null,
  stoppedAt: null,
  actions: { ...none, approve: true, reject: true },
  ...over,
});
const allowances: Allowances = {
  month: "2027-02",
  currency: "SDG",
  enabled: true,
  items: [
    allowance(),
    allowance({
      id: "a2",
      employee: { id: "e2", name: "هدى" },
      name: "بدل مواصلات",
      status: "APPROVED",
      state: "ACTIVE",
      actions: { ...none, stop: true },
    }),
  ],
  waiting: 1,
  monthTotal: "20000.00",
};
const nothingOfMine: MyPayExtrasData = {
  month: "2027-02",
  branch: { id: "b1", name: "الفرع الرئيسي", currency: "SDG" },
  overtimeEnabled: true,
  allowancesEnabled: true,
  overtime: [],
  waitingMinutes: 0,
  approvedMinutes: 0,
  allowances: [],
};
const settings: PayExtraSettings = {
  branchId: "b1",
  currency: "SDG",
  overtimeEnabled: true,
  dayPercent: "35",
  nightPercent: "70",
  nightFromMinute: 1140,
  nightUntilMinute: 420,
  minMinutes: 30,
  hoursPerDay: "8",
  withAllowances: true,
  allowancesEnabled: false,
  templatesWithOvertime: 0,
};

let root: Root | null = null;
let month = overtime;
let own = nothingOfMine;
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
  month = overtime;
  own = nothingOfMine;
  failure = null;
  window.location.hash = "";
  mocks.hidden.list = "";
  mocks.can.mockReset().mockReturnValue(true);
  mocks.notify.mockReset();
  mocks.askConfirm.mockReset().mockResolvedValue(true);
  mocks.askText.mockReset().mockResolvedValue("لم يُطلب منها");
  mocks.apiRequest
    .mockReset()
    .mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method && failure) throw failure;
      if (url.startsWith("/overtime/settings")) return settings;
      if (url.startsWith("/overtime/me")) return own;
      if (url.startsWith("/allowances/people"))
        return [{ employeeProfileId: "e1", name: "سارة" }];
      if (url.startsWith("/allowances")) return allowances;
      return month;
    });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  window.location.hash = "";
});

describe("PAY-EXTRAS-01 overtime", () => {
  it("shows what waits and what was decided, and approves less than was counted", async () => {
    const shown = await show(<PayExtrasPage isArabic />);
    expect(shown).toContain("بانتظار الموافقة");
    expect(shown).toContain("القرار من أحمد");
    expect(shown).toContain("12,500.50");
    expect(shown).toContain("في كشف راتب فبراير 2027 ولم يُعتمد بعد");

    await press("موافقة");
    await write("hours", "3");
    expect(text()).toContain("سجّل الحضور 2 س فقط.");
    expect(button("الموافقة على 3 س")?.disabled).toBe(true);
    await write("hours", "1");
    await write("minutes", "15");
    await press("الموافقة على 1 س 15 د");
    expect(sent()).toEqual([
      ["POST", "/overtime/shifts/s1/approve", { minutes: 75 }],
    ]);
  });

  it("rejects with a reason, and takes a decision back", async () => {
    await show(<PayExtrasPage isArabic />);
    await press("رفض");
    await press("تراجع");
    expect(sent()).toEqual([
      ["POST", "/overtime/shifts/s1/reject", { note: "لم يُطلب منها" }],
      ["POST", "/overtime/o2/undo", {}],
    ]);

    mocks.askText.mockResolvedValue("لا");
    await press("رفض");
    expect(sent()).toHaveLength(2);
  });

  it("says when it is off, when no shift counts it, and what last month still waits for", async () => {
    month = { ...overtime, enabled: false, items: [] };
    expect(await show(<PayExtrasPage isArabic />)).toContain(
      "العمل الإضافي متوقف في هذا الفرع",
    );
    await act(async () => root?.unmount());
    document.body.innerHTML = "";

    month = { ...overtime, templatesWithOvertime: 0, waitingBefore: 2 };
    const shown = await show(<PayExtrasPage isArabic />);
    expect(shown).toContain("لا توجد وردية يُحسب لها الإضافي");
    expect(shown).toContain("أيام تنتظر الموافقة من يناير 2027: 2");
    await press("عرضها");
    expect(mocks.apiRequest.mock.calls.map(([url]) => url)).toContain(
      "/overtime?branchId=b1&month=2027-01",
    );
  });

  it("hides what the settings hide", async () => {
    mocks.hidden.list = "figures clock dayNight decided payslip mine";
    const shown = await show(<PayExtrasPage isArabic />);
    expect(shown).not.toContain("القرار من أحمد");
    expect(shown).not.toContain("في كشف راتب");
    expect(shown).not.toContain("+35%");
    expect(mocks.apiRequest.mock.calls.map(([url]) => url)).not.toContain(
      "/overtime/me",
    );
  });

  it("shows an employee their own only", async () => {
    mocks.can.mockImplementation((code: string) => code === "overtime.own");
    own = {
      ...nothingOfMine,
      overtime: [day({ actions: { decide: false, undo: false } })],
      waitingMinutes: 120,
      allowances: [
        {
          id: "a1",
          name: "بدل سكن",
          amount: "20000.00",
          currency: "SDG",
          startsMonth: "2027-02",
          endsMonth: null,
        },
      ],
    };
    const shown = await show(<PayExtrasPage isArabic />);
    expect(shown).toContain("إضافيّ وبدلاتي");
    expect(shown).toContain("20,000.00");
    expect(button("موافقة")).toBeUndefined();
    expect(mocks.apiRequest.mock.calls.map(([url]) => url)).toEqual([
      "/overtime/me",
    ]);
  });
});

describe("PAY-EXTRAS-01 allowances", () => {
  beforeEach(() => {
    window.location.hash = ALLOWANCES_HASH;
  });

  it("shows each allowance with the steps it allows", async () => {
    const shown = await show(<PayExtrasPage isArabic />);
    expect(shown).toContain("بدل مواصلات");
    expect(shown).toContain("كتبه منى");
    await press("موافقة");
    await press("رفض");
    await press("إيقاف");
    await write("lastMonth", "2026-12");
    expect(button("إيقاف البدل")?.disabled).toBe(true);
    await write("lastMonth", "2027-03");
    await press("إيقاف البدل");
    expect(sent()).toEqual([
      ["POST", "/allowances/a1/approve", {}],
      ["POST", "/allowances/a1/reject", { note: "لم يُطلب منها" }],
      ["POST", "/allowances/a2/stop", { lastMonth: "2027-03" }],
    ]);
  });

  it("does not say there are none when they could not be read", async () => {
    const answer = mocks.apiRequest.getMockImplementation();
    mocks.apiRequest.mockImplementation(async (url: string, init?: object) => {
      if (url.startsWith("/allowances?")) throw new ApiError("down", 500);
      return answer?.(url, init);
    });
    const shown = await show(<PayExtrasPage isArabic />);
    expect(shown).toContain("إعادة المحاولة");
    expect(shown).not.toContain("لا توجد بدلات");
  });

  it("writes one, and keeps what was written when it fails", async () => {
    await show(<PayExtrasPage isArabic />);
    await press("بدل جديد");
    await press("إرسال للموافقة");
    expect(text()).toContain("اختر الموظف.");
    expect(sent()).toEqual([]);
    await write("employeeProfileId", "e1");
    await write("name", "بدل سكن");
    await write("amount", "٢٠٬٠٠٠");
    failure = new ApiError("Nobody writes their own allowance", 403);
    await press("إرسال للموافقة");
    expect(text()).toContain("لا أحد يكتب بدلاً لنفسه.");
    failure = null;
    await press("إرسال للموافقة");
    const calls = mocks.apiRequest.mock.calls.filter(
      ([, init]) => init?.method,
    );
    expect(calls).toHaveLength(2);
    expect(calls[1]?.[1]?.body).toEqual({
      branchId: "b1",
      employeeProfileId: "e1",
      name: "بدل سكن",
      amount: "20000",
      startsMonth: "2027-02",
    });
    // The same allowance keeps its key, so it is written once.
    expect(calls[0]?.[1]?.headers).toBeTruthy();
    expect(calls[1]?.[1]?.headers).toEqual(calls[0]?.[1]?.headers);
  });
});

describe("PAY-EXTRAS-01 my own, words and settings", () => {
  it("stays away from attendance while there is nothing to say", async () => {
    expect(await show(<MyPayExtras compact isArabic />)).toBe("");
  });

  it("says what a day adds and which payslip pays it", () => {
    expect(dayNightText(day(), true)).toBe("نهار 1 س (+35%) · ليل 1 س (+70%)");
    expect(payslipText(day(), true)).toBeNull();
    expect(payslipText({ ...approved, payslip: null }, true)).toBe(
      "يدخل الراتب عند حسابه",
    );
    expect(
      payslipText(
        { ...approved, payslip: { month: "2027-03", approved: true } },
        true,
      ),
    ).toBe("دخل راتب مارس 2027");
    expect(
      payExtraError(
        new ApiError("Nobody decides their own overtime", 403),
        true,
        "",
      ),
    ).toBe("لا أحد يقرر في عمله الإضافي.");
  });

  it("refuses a wrong percentage and hours, then saves", async () => {
    const shown = await show(<PayExtraSettingsPanel isArabic />);
    expect(shown).toContain("لا توجد وردية يُحسب لها الإضافي");
    await write("dayPercent", "400");
    await press("حفظ");
    expect(text()).toContain("اكتب كل نسبة بين 0 و300.");
    await write("dayPercent", "50");
    await write("hoursPerDay", "0");
    await press("حفظ");
    expect(text()).toContain("اكتب ساعات يوم العمل بين 1 و24.");
    expect(sent()).toEqual([]);
    await write("hoursPerDay", "7.5");
    // The field can be emptied before a new number is written.
    await write("minMinutes", "");
    await press("حفظ");
    expect(text()).toContain("اكتب أقل وقت إضافي بين 1 و240 دقيقة.");
    expect(sent()).toEqual([]);
    await write("minMinutes", "45");
    await write("nightFromMinute", "20:00");
    await press("حفظ");
    expect(sent()).toEqual([
      [
        "PUT",
        "/overtime/settings",
        {
          branchId: "b1",
          overtimeEnabled: true,
          dayPercent: "50",
          nightPercent: "70",
          nightFromMinute: 1200,
          nightUntilMinute: 420,
          minMinutes: 45,
          hoursPerDay: "7.5",
          withAllowances: true,
          allowancesEnabled: false,
        },
      ],
    ]);
  });
});
