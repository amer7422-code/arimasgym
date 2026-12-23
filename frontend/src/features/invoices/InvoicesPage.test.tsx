// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BRANCH = "44444444-4444-4444-8444-444444444444";
const INVOICE = "77777777-7777-4777-8777-777777777777";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  auth: {
    hasPermission: vi.fn(() => true),
    branches: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        code: "MAIN",
        name: "الفرع الرئيسي",
      },
    ],
    branchId: "44444444-4444-4444-8444-444444444444",
    isOwner: true,
  },
}));

vi.mock("../../api/client", () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => mocks.auth }));
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));

import InvoicesPage from "./InvoicesPage";
import { resetScreenLayouts } from "../../shared/screenLayout/screenLayouts";

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const listItem = {
  id: INVOICE,
  invoiceNo: "INV-0001",
  issueDate: "2026-12-20",
  total: "150.00",
  outstanding: "40.00",
  currency: "SDG",
  member: { memberNo: 1025, fullName: "سارة علي" },
};
const detail = {
  ...listItem,
  status: "ISSUED",
  subtotal: "150.00",
  discountTotal: "0.00",
  taxTotal: "0.00",
  allocated: "110.00",
  credited: "0.00",
  member: { memberNo: 1025, fullName: "سارة علي", phone: "+249912000001" },
  branch: { name: "الفرع الرئيسي", code: "MAIN" },
  lines: [
    {
      lineNo: 1,
      description: "اشتراك شهري",
      quantity: 1,
      unitPrice: "150.00",
      discount: "0.00",
      lineTotal: "150.00",
    },
  ],
  allocations: [],
  creditNotes: [],
};

// SET-LAYOUT-04: the club hides list columns and the print button from Settings.
describe("invoices screen layout", () => {
  let root: Root;
  const hidden = {
    screen: "invoices",
    fields: {},
    buttons: { print: "HIDDEN" },
    columns: {
      member: "HIDDEN",
      date: "SHOWN",
      outstanding: "HIDDEN",
      currency: "SHOWN",
    },
    canManage: true,
  };

  beforeEach(() => {
    resetScreenLayouts();
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById("root")!);
    mocks.apiRequest.mockReset();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    resetScreenLayouts();
  });

  async function open(screens: unknown[]) {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith(`/invoices?branchId=${BRANCH}`))
        return { items: [listItem], total: 1, page: 1, pageSize: 50 };
      if (path === `/invoices/${INVOICE}`) return detail;
      if (path === "/screen-layouts") return screens;
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<InvoicesPage isArabic />));
    await flush();
  }

  const headers = () =>
    Array.from(document.querySelectorAll("thead th")).map(
      (cell) => cell.textContent,
    );
  const printButton = () =>
    Array.from(document.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("طباعة الفاتورة"),
    );

  async function openDetail() {
    const button = Array.from(document.querySelectorAll("button")).find(
      (item) => item.textContent === "عرض التفاصيل",
    ) as HTMLButtonElement;
    await act(async () => button.click());
    await flush();
  }

  it("shows every column and the print button by default", async () => {
    await open([]);
    expect(headers()).toEqual([
      "رقم الفاتورة",
      "العضو",
      "التاريخ",
      "الإجمالي",
      "المتبقي",
      "العملة",
      "الإجراء",
    ]);
    expect(document.querySelector("tbody")?.textContent).toContain("سارة علي");
    await openDetail();
    expect(printButton()).toBeTruthy();
  });

  it("hides the columns and the print button the club turned off, and keeps the printed copy", async () => {
    await open([hidden]);
    expect(headers()).toEqual([
      "رقم الفاتورة",
      "التاريخ",
      "الإجمالي",
      "العملة",
      "الإجراء",
    ]);
    expect(document.querySelector("tbody")?.textContent).not.toContain(
      "سارة علي",
    );
    await openDetail();
    expect(printButton()).toBeUndefined();
    expect(
      document.getElementById("invoice-print-view")?.textContent,
    ).toContain("INV-0001");
  });
});
