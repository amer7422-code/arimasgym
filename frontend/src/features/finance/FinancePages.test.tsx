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
    branches: [{ id: "b1", name: "الفرع الرئيسي", currency: "SDG" }],
    hasPermission: mocks.can,
    user: { id: "u1" },
  }),
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => {
  const shown = (key: string) => !mocks.hidden.list.split(" ").includes(key);
  return {
    useScreenLayout: () => ({}),
    isShown: (_layout: unknown, _group: string, key: string) => shown(key),
    fieldShown: (_layout: unknown, key: string) => shown(key),
    fieldRequired: () => false,
  };
});
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));

import FinanceSettingsPanel from "../settings/FinanceSettingsPanel";
import InvoiceTemplatePanel from "../settings/InvoiceTemplatePanel";
import { plainTemplate } from "../invoices/invoiceShared";
import AssetsPage from "./AssetsPage";
import BankPage from "./BankPage";
import BudgetHint from "./BudgetHint";
import BudgetsPage from "./BudgetsPage";
import type {
  Asset,
  AssetDetail,
  AssetOptions,
  Depreciation,
} from "./assetsShared";
import type { Budgets } from "./budgetsShared";

const person = { id: "u1", name: "أحمد" };
const asset = (over: Partial<Asset> = {}): Asset => ({
  id: "a1",
  assetNo: "AST-0001",
  name: "جهاز مشي",
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  category: { id: "c1", nameAr: "أجهزة رياضية", nameEn: "Machines" },
  quantity: 1,
  serialNo: null,
  location: "الصالة",
  supplier: null,
  source: "OWNED",
  expense: null,
  currency: "SDG",
  cost: "120000.00",
  residual: "0.00",
  accumulated: "20000.00",
  bookValue: "100000.00",
  acquiredOn: "2026-01-10",
  inUseFrom: "2026-01-10",
  depreciatesFrom: "2026-01",
  lifeMonths: 60,
  monthly: "2000.00",
  note: null,
  state: "IN_USE",
  maintenanceDue: null,
  disposal: null,
  removalReason: null,
  entryId: "e1",
  createdBy: person,
  createdAt: "2027-01-01T08:00:00.000Z",
  actions: {
    edit: true,
    maintain: true,
    remove: true,
    dispose: true,
    undoDisposal: false,
  },
  ...over,
});
const detail: AssetDetail = {
  ...asset(),
  maintenance: [],
  depreciation: [{ month: "2026-12", amount: "2000.00" }],
};
const options: AssetOptions = {
  branchId: "b1",
  currency: "SDG",
  today: "2027-01-10",
  drawerOpen: true,
  assetMinCost: "0.00",
  referenceRequired: true,
  categories: [
    {
      id: "c1",
      nameAr: "أجهزة رياضية",
      nameEn: "Machines",
      lifeMonths: 60,
      isActive: true,
    },
  ],
  suppliers: [],
  can: {
    add: true,
    fromExpense: true,
    dispose: true,
    depreciate: true,
    manageSettings: true,
  },
};
const depreciation: Depreciation = {
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  currency: "SDG",
  next: {
    month: "2026-12",
    total: "2000.00",
    monthClosed: true,
    waiting: 2,
    lines: [
      {
        assetId: "a1",
        assetNo: "AST-0001",
        name: "جهاز مشي",
        amount: "2000.00",
        accumulated: "22000.00",
        bookValue: "98000.00",
      },
    ],
  },
  withoutLife: [],
  runs: [],
  can: { post: true },
};
const row = (
  id: string,
  nameAr: string,
  over: Partial<Budgets["rows"][number]> = {},
): Budgets["rows"][number] => ({
  category: { id, nameAr, nameEn: null, isActive: true },
  budget: null,
  spent: "0.00",
  waiting: "0.00",
  left: null,
  usedPercent: null,
  state: "NONE",
  previousSpent: "0.00",
  ...over,
});
const budgets: Budgets = {
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  currency: "SDG",
  month: "2027-01",
  currentMonth: "2027-01",
  warnPercent: 80,
  rows: [
    row("rent", "إيجار", {
      budget: "100000.00",
      spent: "120000.00",
      left: "-20000.00",
      usedPercent: 120,
      state: "OVER",
    }),
    row("water", "مرافق", { previousSpent: "5000.00" }),
  ],
  totals: {
    budget: "100000.00",
    spent: "120000.00",
    left: "-20000.00",
    usedPercent: 120,
    state: "OVER",
    waiting: "0.00",
    unplanned: "0.00",
    previousSpent: "5000.00",
  },
  year: Array.from({ length: 12 }, (_, index) => ({
    month: `2027-${String(index + 1).padStart(2, "0")}`,
    budget: index === 0 ? "100000.00" : "0.00",
    spent: index === 0 ? "120000.00" : "0.00",
  })),
  can: { manage: true },
};

let root: Root | null = null;
let answers: Record<string, unknown>;

// Money carries invisible marks that keep its digits in order; they say nothing here.
const text = () =>
  (document.body.textContent ?? "").replace(/[\u2066-\u2069]/g, "");
const button = (words: string) =>
  [...document.querySelectorAll("button")].find(
    (one) => one.textContent?.trim() === words,
  );
const sent = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => init?.method)
    .map(([url, init]) => [init.method, url, init.body]);
async function show(element: ReactElement) {
  const box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
  await act(async () => root?.render(element));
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
  vi.resetAllMocks();
  mocks.hidden.list = "";
  mocks.can.mockReturnValue(true);
  window.location.hash = "";
  answers = {
    "/assets": {
      items: [asset()],
      total: 1,
      page: 1,
      pageSize: 25,
      totals: [
        {
          currency: "SDG",
          count: 1,
          cost: "120000.00",
          accumulated: "20000.00",
          bookValue: "100000.00",
        },
      ],
      withoutLife: 0,
    },
    "/assets/options": options,
    "/assets/a1": detail,
    "/assets/expenses": [],
    "/assets/depreciation": depreciation,
    "/budgets": budgets,
    "/bank/options": {
      branchId: "b1",
      currency: "SDG",
      today: "2027-01-10",
      accounts: [],
      can: { reconcile: true },
    },
    "/bank/statements": { items: [], total: 0, page: 1, pageSize: 25 },
  };
  mocks.apiRequest.mockImplementation(async (url: string) => {
    const path = url.split("?")[0] ?? "";
    if (!(path in answers)) throw new Error(`unexpected ${url}`);
    return answers[path];
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("FIN-PAGES-01 assets", () => {
  it("lists what the branch owns with its value now, and hides what Settings hide", async () => {
    mocks.hidden.list = "monthly totals depreciationTab";
    await show(<AssetsPage isArabic />);
    expect(text()).toContain("جهاز مشي");
    expect(text()).toContain("100,000.00");
    expect(text()).not.toContain("2,000.00");
    expect(button("الإهلاك")).toBeUndefined();
  });

  it("records a sale with what it gains or loses, and asks for a reference unless it is cash", async () => {
    await show(<AssetsPage isArabic />);
    await press("التفاصيل");
    await press("بيع أو استبعاد");
    answers["/assets/a1/dispose"] = detail;
    await write("amount", "90,000");
    expect(text()).toContain("تُسجَّل خسارة 10,000.00");
    await write("method", "BANK_TRANSFER");
    await write("reason", "قديم");
    await press("تسجيل البيع");
    expect(sent()).toEqual([]);
    expect(text()).toContain("اكتب رقم المرجع.");
    await write("reference", "TRX-1");
    await press("تسجيل البيع");
    expect(sent()).toEqual([
      [
        "POST",
        "/assets/a1/dispose",
        {
          kind: "SOLD",
          disposedOn: "2027-01-10",
          reason: "قديم",
          amount: "90000",
          method: "BANK_TRANSFER",
          reference: "TRX-1",
        },
      ],
    ]);
  });

  it("sells for cash only into an open drawer", async () => {
    answers["/assets/options"] = { ...options, drawerOpen: false };
    await show(<AssetsPage isArabic />);
    await press("التفاصيل");
    await press("بيع أو استبعاد");
    await write("amount", "500");
    await write("reason", "قديم");
    expect(text()).toContain("ولا يوجد درج مفتوح الآن");
    await press("تسجيل البيع");
    expect(sent()).toEqual([]);
  });

  it("writes a maintenance without touching money", async () => {
    await show(<AssetsPage isArabic />);
    await press("التفاصيل");
    await press("تسجيل صيانة");
    answers["/assets/a1/maintenance"] = detail;
    await write("note", "تغيير السير");
    await write("nextOn", "2027-07-01");
    await press("حفظ");
    expect(sent()).toEqual([
      [
        "POST",
        "/assets/a1/maintenance",
        {
          startsOn: "2027-01-10",
          note: "تغيير السير",
          nextOn: "2027-07-01",
        },
      ],
    ]);
  });

  it("posts a month with the total that was read, after saying it is closed", async () => {
    await show(<AssetsPage isArabic />);
    await press("الإهلاك");
    expect(text()).toContain("الأشهر المنتظرة: 2");
    mocks.askConfirm.mockResolvedValueOnce(false);
    await press("تسجيل الإهلاك");
    expect(sent()).toEqual([]);
    mocks.askConfirm.mockResolvedValueOnce(true);
    await press("تسجيل الإهلاك");
    expect(mocks.askConfirm.mock.calls[1]?.[0].message).toContain("الشهر مغلق");
    expect(sent()).toEqual([
      [
        "POST",
        "/assets/depreciation",
        { branchId: "b1", month: "2026-12", total: "2000.00" },
      ],
    ]);
  });
});

describe("FIN-PAGES-01 budgets", () => {
  it("says what was passed in words, and sends only the lines that changed", async () => {
    await show(<BudgetsPage isArabic />);
    expect(text()).toContain("تجاوز الميزانية");
    expect(text()).not.toContain("-20,000.00");
    await press("تعديل الميزانية");
    await write("budget-water", "abc");
    await press("حفظ الميزانية");
    expect(sent()).toEqual([]);
    await write("budget-water", "8,000");
    expect(text()).toContain("108,000.00");
    await press("حفظ الميزانية");
    expect(sent()).toEqual([
      [
        "PUT",
        "/budgets",
        {
          branchId: "b1",
          month: "2027-01",
          items: [{ categoryId: "water", amount: "8000" }],
        },
      ],
    ]);
  });

  it("takes a budget away when its line is emptied", async () => {
    await show(<BudgetsPage isArabic />);
    await press("تعديل الميزانية");
    await write("budget-rent", "");
    await press("حفظ الميزانية");
    expect(sent()[0]?.[2]).toMatchObject({
      items: [{ categoryId: "rent", amount: null }],
    });
  });

  it("shows a reader no way to write", async () => {
    answers["/budgets"] = { ...budgets, can: { manage: false } };
    await show(<BudgetsPage isArabic />);
    expect(button("تعديل الميزانية")).toBeUndefined();
    expect(button("نسخ إلى أشهر أخرى")).toBeUndefined();
  });

  it("tells whoever may read budgets what an expense leaves, and nobody else", async () => {
    const hint = (
      <BudgetHint
        amount="500"
        branchId="b1"
        categoryId="rent"
        isArabic
        spentOn="2027-01-05"
      />
    );
    answers["/budgets"] = {
      ...budgets,
      rows: [row("rent", "إيجار", { budget: "1000.00", left: "800.00" })],
    };
    await show(hint);
    expect(text()).toContain("300.00");
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    mocks.apiRequest.mockClear();
    mocks.can.mockReturnValue(false);
    await show(hint);
    expect(text()).toBe("");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});

describe("FIN-PAGES-01 bank and settings", () => {
  it("opens the bank page with nothing written yet", async () => {
    await show(<BankPage isArabic />);
    expect(text()).toContain("مطابقة البنك");
    expect(sent()).toEqual([]);
  });

  it("saves the limits of a branch and the years of a kind", async () => {
    answers["/finance-settings"] = {
      branchId: "b1",
      currency: "SDG",
      assetMinCost: "0.00",
      budgetWarnPercent: 80,
    };
    answers["/finance-settings/asset-categories"] = [
      { ...options.categories[0], lifeMonths: null },
    ];
    await show(<FinanceSettingsPanel isArabic />);
    expect(text()).toContain("بلا مدة مقترحة");
    await write("assetMinCost", "50,000");
    await press("حفظ");
    await press("تعديل");
    answers["/finance-settings/asset-categories/c1"] = options.categories[0];
    await write("years", "5");
    await press("حفظ النوع");
    expect(sent()).toEqual([
      [
        "PUT",
        "/finance-settings",
        { branchId: "b1", assetMinCost: "50000", budgetWarnPercent: 80 },
      ],
      [
        "PATCH",
        "/finance-settings/asset-categories/c1",
        { nameAr: "أجهزة رياضية", nameEn: "Machines", lifeMonths: 60 },
      ],
    ]);
    expect(text()).toContain("5 سنوات");
  });

  it("previews the printed invoice before it is saved, and gives the preview no print id", async () => {
    answers["/invoice-templates"] = {
      ...plainTemplate({ name: "الفرع الرئيسي", code: "MAIN" }),
      clubName: "نادي النيل",
    };
    await show(<InvoiceTemplatePanel isArabic />);
    await write("legalName", "شركة النيل الرياضية");
    expect(document.querySelector("h1")?.textContent).toBe(
      "شركة النيل الرياضية",
    );
    expect(document.getElementById("invoice-print-view")).toBeNull();
    await press("حفظ");
    expect(sent()[0]?.[2]).toMatchObject({
      branchId: "b1",
      legalName: "شركة النيل الرياضية",
      taxNumber: "",
      paper: "A4",
    });
  });
});
