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
  auth: { branchId: "b1" as string | null },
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
    branchId: mocks.auth.branchId,
    branches: [
      { id: "b1", name: "فرع الرياض" },
      { id: "b2", name: "فرع الخرطوم" },
    ],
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
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import AccountingSettingsPanel from "../settings/AccountingSettingsPanel";
import AccountingPage from "./AccountingPage";
import IncomeForm from "./IncomeForm";
import JournalForm from "./JournalForm";
import {
  accountingError,
  draftTotals,
  entryRoute,
  incomeByCurrency,
  monthsToShow,
  periodOf,
  periodRange,
  sourceText,
  statementCsv,
  type AccountingOptions,
  type AccountingSettings,
  type Journal,
  type Months,
  type Overview,
} from "./accountingShared";
import { documentNo, memoText } from "./entryNotes";

const account = (code: string, nameAr: string) => ({
  code,
  nameAr,
  nameEn: `Account ${code}`,
});
const settings: AccountingSettings = {
  branchId: "b1",
  currency: "SDG",
  journalsEnabled: true,
  secondPersonRequired: false,
  backdateDays: 31,
  incomeEnabled: true,
  incomeReferenceRequired: true,
  autoCloseMonth: false,
  closeAfterDays: 5,
};
const options: AccountingOptions = {
  ...settings,
  today: "2027-01-10",
  drawerOpen: false,
  postsAtOnce: false,
  closedUntil: "2026-12-31",
  hasOpeningBalances: false,
  accounts: [
    { ...account("1020", "البنك"), type: "ASSET" },
    { ...account("2300", "قروض"), type: "LIABILITY" },
    { ...account("3000", "أرصدة افتتاحية"), type: "EQUITY" },
    { ...account("3100", "رأس المال"), type: "EQUITY" },
    { ...account("4300", "إيجارات"), type: "REVENUE" },
  ],
  incomeAccounts: [account("4300", "إيجارات")],
  can: {
    createJournal: true,
    recordIncome: true,
    closeMonth: true,
    reopenMonth: true,
    manageAccounts: true,
  },
};
const nothing = { revenue: "0.00", expenses: "0.00", net: "0.00" };
const overview: Overview = {
  month: "2027-01",
  today: "2027-01-10",
  journalsWaiting: 2,
  monthToClose: "2026-12",
  closedUntil: null,
  currencies: [
    {
      currency: "SDG",
      month: { revenue: "12000.00", expenses: "2000.00", net: "10000.00" },
      previousMonth: nothing,
      cash: [{ ...account("1020", "البنك"), amount: "8500.00" }],
      cashTotal: "8500.00",
      receivables: "1500.00",
      payables: "300.00",
      trend: [{ month: "2027-01", ...nothing }],
    },
  ],
};
const waiting: Journal = {
  id: "j1",
  journalNo: "RYD-JV-000001",
  kind: "GENERAL",
  branchId: "b1",
  branchName: "فرع الرياض",
  entryDate: "2027-01-09",
  memo: "رأس مال",
  currency: "SDG",
  total: "1000.00",
  status: "PENDING",
  lines: [
    {
      ...account("1020", "البنك"),
      debit: "1000.00",
      credit: "0.00",
      description: null,
    },
    {
      ...account("3100", "رأس المال"),
      debit: "0.00",
      credit: "1000.00",
      description: null,
    },
  ],
  requestedBy: { id: "u2", name: "سارة" },
  requestedAt: "2027-01-09T09:00:00.000Z",
  decidedBy: null,
  decidedAt: null,
  decisionNote: null,
  entryId: null,
  reversedBy: null,
  reversedAt: null,
  reversalReason: null,
  reversalEntryId: null,
  actions: { approve: true, reject: true, withdraw: false, reverse: false },
};
const months: Months = {
  branchId: "b1",
  branchName: "فرع الرياض",
  year: 2027,
  monthToClose: "2027-01",
  autoCloseMonth: false,
  closeAfterDays: 5,
  months: [
    {
      month: "2027-01",
      state: "OPEN",
      entries: 4,
      journalsWaiting: 0,
      results: [{ currency: "SDG", ...nothing }],
      closedAt: null,
      closedBy: null,
      automatic: false,
      note: null,
      reopenedAt: null,
      reopenReason: null,
      actions: { close: true, reopen: false },
    },
  ],
};

type Init = {
  method?: string;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
};
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method)
    .map(([url, init]) => ({ url: url as string, ...(init as Init) }));
const asked = (part: string) =>
  mocks.apiRequest.mock.calls.some(([url]) => (url as string).includes(part));
async function answer(url: string, init?: Init): Promise<unknown> {
  if (url.startsWith("/accounting/options")) return options;
  if (url.startsWith("/accounting/overview")) return overview;
  if (url.startsWith("/accounting/months")) return months;
  if (url.startsWith("/accounting/settings"))
    return { ...settings, ...init?.body };
  if (url.startsWith("/accounting/journals?"))
    return {
      items: [waiting],
      total: 1,
      page: 1,
      pageSize: 20,
      pendingCount: 1,
    };
  if (url.startsWith("/accounting/journals")) return waiting;
  throw new Error(`unexpected ${url}`);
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
async function fill(name: string, value: string) {
  const field = document.querySelector<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >(`[name="${name}"]`);
  if (!field) throw new Error(`no field: ${name}`);
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field) as object,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(field, value);
    field.dispatchEvent(
      new Event(field instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}
const layout = {} as ScreenLayout;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.layout.hidden = "";
  mocks.layout.required = "";
  mocks.auth.branchId = "b1";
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

describe("ACC-02 accounting page", () => {
  it("opens on this month's result, where the money is and what waits", async () => {
    const container = await show(<AccountingPage isArabic />);
    const text = container.textContent ?? "";
    for (const words of [
      "10,000.00",
      "8,500.00",
      "1,500.00",
      "القيود التي تنتظر الموافقة: 2",
      "الإغلاق اختياري",
    ])
      expect(text).toContain(words);
    await press("عرضها");
    expect(asked("status=PENDING")).toBe(true);
    expect(container.textContent).toContain("RYD-JV-000001");
  });

  it("hides the parts the club switched off", async () => {
    mocks.layout.hidden = "monthsTab ledgerTab cashAccounts";
    const container = await show(<AccountingPage isArabic />);
    const tabs = [...container.querySelectorAll('[role="tab"]')].map(
      (tab) => tab.textContent,
    );
    expect(tabs).not.toContain("إغلاق الأشهر");
    expect(tabs).not.toContain("دفتر الأستاذ");
    expect(tabs).toContain("القوائم المالية");
    expect(container.textContent).not.toContain("أين المال الآن");
    expect(container.textContent).not.toContain("فتح الأشهر");
  });

  it("reads every branch together only when asked", async () => {
    await show(<AccountingPage isArabic />);
    expect(asked("/accounting/overview?branchId=b1")).toBe(true);
    const branches = document.querySelector("select");
    await act(async () => {
      if (branches) {
        branches.value = "all";
        branches.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    expect(
      mocks.apiRequest.mock.calls.some(
        ([url]) => url === "/accounting/overview",
      ),
    ).toBe(true);
  });

  it("closes a month after one question, and not at all after a no", async () => {
    await show(<AccountingPage isArabic />);
    await press("إغلاق الأشهر");
    mocks.askConfirm.mockResolvedValueOnce(false);
    const close = () =>
      [...document.querySelectorAll("table button")].find((one) =>
        one.textContent?.includes("إغلاق"),
      ) as HTMLButtonElement;
    await act(async () => close().click());
    expect(sent()).toEqual([]);
    await act(async () => close().click());
    expect(sent()[0]).toMatchObject({
      url: "/accounting/months/close",
      body: { branchId: "b1", month: "2027-01" },
    });
  });
});

describe("ACC-02 writing in the accounts", () => {
  it("sends a journal only when its two sides are equal, once for each try", async () => {
    const saved = vi.fn();
    await show(
      <JournalForm
        isArabic
        kind="GENERAL"
        layout={layout}
        onClose={() => undefined}
        onSaved={saved}
        options={options}
      />,
    );
    expect(document.body.textContent).toContain("سينتظر موافقة شخص آخر");
    await fill("memo", "رأس مال");
    await fill("account-1", "1020");
    await fill("debit-1", "١٬٠٠٠");
    await fill("account-2", "3100");
    await fill("credit-2", "900");
    await press("إرسال للموافقة");
    expect(sent()).toEqual([]);
    expect(document.body.textContent).toContain("100.00");

    await fill("credit-2", "1000");
    mocks.apiRequest.mockRejectedValueOnce(
      new ApiError("The month of this day is closed for the branch", 409),
    );
    await press("إرسال للموافقة");
    expect(document.body.textContent).toContain("شهر هذا التاريخ مغلق");
    await press("إرسال للموافقة");
    const [first, second] = sent();
    expect(first?.body).toEqual({
      branchId: "b1",
      kind: "GENERAL",
      entryDate: "2027-01-10",
      memo: "رأس مال",
      lines: [
        { accountCode: "1020", debit: "1000" },
        { accountCode: "3100", credit: "1000" },
      ],
    });
    expect(second?.headers?.["Idempotency-Key"]).toBe(
      first?.headers?.["Idempotency-Key"],
    );
    expect(saved).toHaveBeenCalledWith(waiting);
  });

  it("asks for one figure for each opening balance and says where the rest goes", async () => {
    await show(
      <JournalForm
        isArabic
        kind="OPENING"
        layout={layout}
        onClose={() => undefined}
        onSaved={() => undefined}
        options={{ ...options, postsAtOnce: true }}
      />,
    );
    const offered = [
      ...document.querySelectorAll<HTMLOptionElement>(
        '[name="account-1"] option',
      ),
    ].map((one) => one.value);
    expect(offered).toEqual(["", "1020", "2300", "3100"]);
    await fill("account-1", "1020");
    await fill("balance-1", "900");
    await fill("account-2", "2300");
    await fill("balance-2", "250");
    expect(document.body.textContent).toContain("الفرق يُسجَّل في حساب");
    expect(document.body.textContent).toContain("650.00");
    await press("ترحيل القيد");
    expect(sent()[0]?.body).toMatchObject({
      kind: "OPENING",
      lines: [
        { accountCode: "1020", debit: "900" },
        { accountCode: "2300", credit: "250" },
      ],
    });
  });

  it("takes no cash without an open drawer, and asks for what the club requires", async () => {
    mocks.layout.required = "payer";
    await show(
      <IncomeForm
        isArabic
        layout={layout}
        onClose={() => undefined}
        onSaved={() => undefined}
        options={options}
      />,
    );
    expect(document.body.textContent).toContain("لا يوجد درج مفتوح الآن");
    await fill("method", "BANK_TRANSFER");
    await fill("accountCode", "4300");
    await fill("amount", "250");
    await press("تسجيل الإيراد");
    expect(document.body.textContent).toContain("اكتب رقم المرجع.");
    expect(document.body.textContent).toContain("اكتب ممن استُلم المبلغ.");
    expect(sent()).toEqual([]);
  });

  it("saves the rules of one branch", async () => {
    await show(<AccountingSettingsPanel isArabic />);
    await fill("backdateDays", "7");
    const second = [
      ...document.querySelectorAll<HTMLElement>('[role="switch"]'),
    ][1];
    await act(async () => second?.click());
    await press("حفظ");
    expect(sent()[0]).toMatchObject({
      url: "/accounting/settings",
      method: "PUT",
      body: { branchId: "b1", backdateDays: 7, secondPersonRequired: true },
    });
  });
});

describe("ACC-02 words and figures", () => {
  it("knows the days of each ready-made period", () => {
    expect(periodRange("lastMonth", "2027-01-10")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(periodRange("quarter", "2027-05-02")).toEqual({
      from: "2027-04-01",
      to: "2027-05-02",
    });
    expect(
      periodOf({ from: "2026-01-01", to: "2026-12-31" }, "2027-01-10"),
    ).toBe("lastYear");
    expect(
      periodOf({ from: "2026-01-02", to: "2026-12-31" }, "2027-01-10"),
    ).toBeNull();
  });

  it("adds a journal up in whole cents", () => {
    expect(
      draftTotals([
        { debit: "0.10", credit: null },
        { debit: "0.20", credit: null },
        { debit: null, credit: "0.30" },
      ]),
    ).toEqual({ debit: "0.30", credit: "0.30", difference: 0 });
  });

  it("never adds two currencies together", () => {
    const row = (code: string, currency: string, amount: string) => ({
      ...account(code, code),
      currency,
      amount,
      count: 1,
    });
    expect(
      incomeByCurrency([
        row("4300", "SDG", "10.00"),
        row("4310", "SDG", "25.50"),
        row("4300", "EGP", "7.00"),
      ]).map((one) => [
        one.currency,
        one.amount,
        one.rows.map((each) => each.code),
      ]),
    ).toEqual([
      ["EGP", "7.00", ["4300"]],
      ["SDG", "35.50", ["4310", "4300"]],
    ]);
  });

  it("reads the number of a document from its entry, and opens where it came from", () => {
    expect(documentNo("journal RYD-JV-000001 reversed")).toBe("RYD-JV-000001");
    expect(documentNo("a note of its own")).toBeNull();
    expect(memoText("income RYD-INC-000002", true)).toBe("RYD-INC-000002");
    expect(sourceText("EXPENSE", true)).toBe("مصروف");
    expect(sourceText("SOMETHING_NEW", true)).toBe("SOMETHING_NEW");
    expect(entryRoute({ kind: "member", memberId: "m 1" })).toBe(
      "#/members/m%201",
    );
    expect(entryRoute({ kind: "income" })).toBeNull();
  });

  it("says the note of an automatic entry in the reader's language, and leaves a person's words alone", () => {
    const said = (memo: string | null) => memoText(memo, true);
    expect(said("payment BANK_TRANSFER from member 13")).toBe(
      "تحويل بنكي من العضو رقم 13",
    );
    expect(memoText("payment BANK_TRANSFER from member 13", false)).toBe(
      "Bank transfer from member 13",
    );
    expect(said("service BK-7 payment CASH")).toBe("حجز BK-7، نقدي");
    expect(said("credit note for RYD-9: left the city")).toBe(
      "عن الفاتورة RYD-9: left the city",
    );
    expect(said("payroll 2026-12")).toBe("رواتب 12/2026");
    expect(said("شهر جيم for member 4")).toBe("شهر جيم، العضو رقم 4");
    expect(said("Cancellation fee for member 4")).toBe("العضو رقم 4");
    expect(said("ملاحظة كتبها موظف")).toBe("ملاحظة كتبها موظف");
    expect(said(null)).toBe("");
  });

  it("leaves out the months before the first entry, and keeps an empty one after it", () => {
    const month = (key: string, change: Partial<Months["months"][number]>) => ({
      ...(months.months[0] as Months["months"][number]),
      month: key,
      state: "OPEN" as const,
      entries: 0,
      journalsWaiting: 0,
      actions: { close: false, reopen: false },
      ...change,
    });
    const year = [
      month("2026-01", {}),
      month("2026-02", { entries: 3 }),
      month("2026-03", {}),
      month("2026-04", { state: "CURRENT" }),
      month("2026-05", { state: "FUTURE" }),
    ];
    expect(monthsToShow(year).map((one) => one.month)).toEqual([
      "2026-02",
      "2026-03",
      "2026-04",
    ]);
    expect(monthsToShow(year.slice(0, 1))).toEqual([]);
  });

  it("says a refusal in Arabic and leaves an unknown one as it came", () => {
    const refusal = new ApiError("Nobody decides a journal they wrote", 403);
    expect(accountingError(refusal, true, "x")).toBe(
      "لا أحد يوافق على قيد كتبه بنفسه.",
    );
    expect(accountingError(refusal, false, "x")).toBe(
      "Nobody decides a journal they wrote",
    );
    expect(accountingError(new ApiError("New words", 400), true, "x")).toBe(
      "New words",
    );
    expect(accountingError("?", true, "x")).toBe("x");
  });

  it("writes a statement to a file with its totals", () => {
    const file = statementCsv(
      {
        kind: "income",
        data: {
          from: "2027-01-01",
          to: "2027-01-10",
          previousFrom: "2026-12-22",
          previousTo: "2026-12-31",
          currencies: [
            {
              currency: "SDG",
              revenue: [
                {
                  ...account("4300", "إيجارات"),
                  amount: "250.00",
                  previous: "0.00",
                },
              ],
              expenses: [],
              totals: { revenue: "250.00", expenses: "0.00", net: "250.00" },
              previous: nothing,
            },
          ],
        },
      },
      true,
    );
    expect(file.split("\n")).toHaveLength(5);
    expect(file).toContain("4300");
    expect(file.split("\n").at(-1)).toContain("صافي الربح أو الخسارة");
  });
});
