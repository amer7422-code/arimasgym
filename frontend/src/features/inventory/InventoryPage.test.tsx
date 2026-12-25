// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Init = { method?: string; body?: unknown };
const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
  askText: vi.fn(),
  downloadText: vi.fn(),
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
  useAuth: () => ({ branchId: "b1", hasPermission: mocks.can }),
}));
vi.mock("../../shared/liveSync/useAutoRefresh", () => ({
  useAutoRefresh: () => undefined,
}));
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: (_layout: unknown, _group: string, key: string) =>
    !mocks.hidden.list.split(" ").includes(key),
  fieldShown: () => true,
  fieldRequired: (_layout: unknown, key: string) => key === "supplier",
}));
vi.mock("../../shared/ui/ConfirmDialog", () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));
vi.mock("../hr/attendanceCsv", () => ({ downloadText: mocks.downloadText }));

import InventoryPage from "./InventoryPage";
import {
  countLines,
  lineTotal,
  purchaseState,
  type StockRow,
} from "./inventoryShared";

const piece = { id: "u1", nameAr: "قطعة", nameEn: "Piece" };
const water: StockRow = {
  productId: "p1",
  name: "مياه",
  code: null,
  category: null,
  currency: "SDG",
  price: "200.00",
  unit: piece,
  purchaseUnits: [
    { unitId: "u1", nameAr: "قطعة", nameEn: "Piece", factor: "1" },
    { unitId: "u2", nameAr: "كرتونة", nameEn: "Carton", factor: "12" },
  ],
  stock: { quantity: "10", lowStockThreshold: null, status: "IN_STOCK" },
  costPrice: "100.00",
  value: "1000.00",
};
const bar: StockRow = {
  ...water,
  productId: "p2",
  name: "بار",
  stock: null,
  costPrice: null,
  value: null,
};
const supplier = {
  id: "s1",
  name: "شركة النيل",
  phone: null,
  note: null,
  isActive: true,
  balances: [
    {
      currency: "SDG",
      purchases: 1,
      total: "1200.00",
      paid: "0.00",
      waiting: "0.00",
      owed: "1200.00",
    },
  ],
};
const purchase = {
  id: "x1",
  purchaseNo: "B1-PUR-000001",
  branchId: "b1",
  branchName: "الفرع الرئيسي",
  supplier: { id: "s1", name: "شركة النيل" },
  supplierInvoiceNo: null,
  purchasedOn: "2026-12-25",
  currency: "SDG",
  status: "RECEIVED",
  lineCount: 1,
  total: "1200.00",
  paid: "0.00",
  waiting: "0.00",
  owed: "1200.00",
  note: null,
  lines: [],
  payments: [],
  recordedBy: { id: "u9", name: "منى" },
  recordedAt: "2026-12-25T08:00:00.000Z",
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  actions: { pay: true, cancel: true },
};
const transfer = {
  id: "t1",
  transferNo: "B2-TRF-000001",
  fromBranch: { id: "b2", name: "فرع بحري" },
  toBranch: { id: "b1", name: "الفرع الرئيسي" },
  status: "SENT",
  lineCount: 1,
  sentBy: { id: "u8", name: "سامي" },
  sentAt: "2026-12-25T08:00:00.000Z",
  decidedBy: null,
  decidedAt: null,
  note: null,
  decisionNote: null,
  lines: [
    {
      lineNo: 1,
      productId: "z9",
      productName: "بار بروتين",
      unit: piece,
      quantity: "4",
      toProductId: null,
      toProductName: null,
      suggestedProductId: "p2",
    },
  ],
  actions: { receive: true, cancel: true },
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.hidden.list = "";
  for (const mock of [
    mocks.apiRequest,
    mocks.askConfirm,
    mocks.askText,
    mocks.downloadText,
    mocks.notify,
    mocks.can,
  ])
    mock.mockReset();
  mocks.can.mockReturnValue(true);
  mocks.askConfirm.mockResolvedValue(true);
  mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
    if (init?.method === "POST") {
      if (path === "/inventory/counts") return { counted: 1, changed: [{}] };
      return path.startsWith("/stock-transfers") ? transfer : purchase;
    }
    if (path.startsWith("/inventory/stock"))
      return {
        currency: "SDG",
        costs: true,
        rows: [water, bar],
        truncated: false,
        totals: [
          {
            currency: "SDG",
            value: "1000.00",
            saleValue: "2000.00",
            withoutCost: 0,
          },
        ],
      };
    if (path === "/suppliers") return [supplier];
    if (path.startsWith("/purchases?"))
      return {
        items: [purchase],
        total: 1,
        page: 1,
        pageSize: 25,
        owed: [{ currency: "SDG", amount: "1200.00", purchases: 1 }],
      };
    if (path === "/purchases/x1") return purchase;
    if (path.startsWith("/expenses/options"))
      return {
        branchId: "b1",
        currency: "SDG",
        enabled: true,
        approvalLimit: "500.00",
        referenceRequired: true,
        payeeRequired: false,
        noteRequired: false,
        backdateDays: 31,
        today: "2026-12-25",
        drawerOpen: false,
        approves: false,
        categories: [],
      };
    if (path.startsWith("/stock-transfers?"))
      return {
        items: [transfer],
        total: 1,
        page: 1,
        pageSize: 25,
        incoming: 1,
      };
    if (path === "/stock-transfers/t1") return transfer;
    if (path.startsWith("/inventory/profit")) return { rows: [], totals: [] };
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
const lastButton = (text: string) =>
  Array.from(document.querySelectorAll("button"))
    .filter((b) => b.textContent?.trim() === text)
    .at(-1) as HTMLButtonElement;
const field = <T extends HTMLElement>(label: string) => {
  const found = Array.from(document.querySelectorAll("label")).find((l) =>
    l.textContent?.trim().startsWith(label),
  );
  return document.getElementById(found?.htmlFor ?? "") as T;
};
async function fill(
  element: HTMLInputElement | HTMLSelectElement,
  value: string,
) {
  const proto =
    element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}
const posts = () =>
  mocks.apiRequest.mock.calls
    .filter(([, init]) => (init as Init | undefined)?.method === "POST")
    .map(([path, init]) => [path, (init as Init).body]);
const click = (target: HTMLElement) => act(async () => target.click());

async function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<InventoryPage isArabic />));
  return container;
}

describe("INV-01: the inventory page", () => {
  it("records a purchase in cartons and opens it to be paid", async () => {
    await mount();
    await click(button("شراء جديد"));
    // Nothing is sent while the supplier and the line are empty.
    await click(button("تسجيل الشراء"));
    expect(posts()).toEqual([]);
    expect(document.body.textContent).toContain("اختر المورد.");

    await fill(field<HTMLSelectElement>("المورد"), "s1");
    await fill(
      Array.from(document.querySelectorAll("select")).find((s) =>
        Array.from(s.options).some((o) => o.value === "p1"),
      ) as HTMLSelectElement,
      "p1",
    );
    await fill(field<HTMLSelectElement>("الوحدة"), "u2");
    await fill(field<HTMLInputElement>("الكمية"), "1");
    await fill(field<HTMLInputElement>("سعر الوحدة"), "1200");
    await click(button("تسجيل الشراء"));
    expect(posts()).toEqual([
      [
        "/purchases",
        expect.objectContaining({
          branchId: "b1",
          supplierId: "s1",
          lines: [
            {
              productId: "p1",
              unitId: "u2",
              quantity: "1",
              unitCost: "1200",
            },
          ],
        }),
      ],
    ]);
    // The new purchase opens by itself. Its payment is above the branch's limit, so it goes for approval.
    expect(document.body.textContent).toContain("الشراء B1-PUR-000001");
    await click(button("دفع للمورد"));
    expect(document.body.textContent).toContain("سينتظر الموافقة");
    await click(button("إرسال للموافقة"));
    expect(posts().at(-1)).toEqual([
      "/purchases/x1/payments",
      { amount: "1200.00", method: "CASH", spentOn: "2026-12-25" },
    ]);
    // Within the limit cash leaves at once, and no drawer is open.
    await click(button("دفع للمورد"));
    await fill(field<HTMLInputElement>("المبلغ"), "100");
    expect(button("تسجيل الدفع").disabled).toBe(true);
  });

  it("corrects only what was counted", async () => {
    await mount();
    await click(button("بدء الجرد"));
    const boxes = document.querySelectorAll<HTMLInputElement>(
      'input[aria-label^="العدد على الرف"]',
    );
    // The untracked product has nothing to count against.
    expect(boxes).toHaveLength(1);
    await fill(boxes[0]!, "8");
    expect(document.body.textContent).toContain("عُدّ 1 منتج، وفي 1 منها فرق.");
    await click(button("حفظ الجرد"));
    expect(posts()).toEqual([
      [
        "/inventory/counts",
        {
          branchId: "b1",
          lines: [{ productId: "p1", counted: "8", expected: "10" }],
        },
      ],
    ]);
  });

  it("says goods are on their way, and receives them into this branch's product", async () => {
    const view = await mount();
    expect(view.textContent).toContain("بضاعة في الطريق إلى هذا الفرع");
    await click(button("عرضها"));
    await click(button("استلام"));
    // The suggested product is not tracked yet, so its shelf has to be counted first.
    await click(lastButton("استلام البضاعة"));
    expect(posts()).toEqual([]);
    await fill(field<HTMLInputElement>("الموجود منه على الرف الآن"), "0");
    await click(lastButton("استلام البضاعة"));
    expect(posts()).toEqual([
      [
        "/stock-transfers/t1/receive",
        { lines: [{ lineNo: 1, toProductId: "p2", openingQuantity: "0" }] },
      ],
    ]);
  });

  it("goes from a supplier to their purchases", async () => {
    await mount();
    await click(button("الموردون"));
    await click(button("مشترياته"));
    expect(mocks.apiRequest.mock.calls.at(-1)?.[0]).toBe(
      "/purchases?branchId=b1&supplierId=s1&page=1&pageSize=25",
    );
    await click(button("مشتريات شركة النيل فقط: عرض الكل"));
    expect(mocks.apiRequest.mock.calls.at(-1)?.[0]).toBe(
      "/purchases?branchId=b1&page=1&pageSize=25",
    );
  });

  it("shows each part only with its permission and while the club leaves it on", async () => {
    mocks.can.mockImplementation((code: string) =>
      ["stock.read", "purchase.read"].includes(code),
    );
    mocks.hidden.list = "suppliers";
    await mount();
    expect(button("المخزون")).toBeDefined();
    expect(button("المشتريات")).toBeDefined();
    for (const gone of [
      "الموردون",
      "النقل بين الفروع",
      "ربح المنتجات",
      "شراء جديد",
      "بدء الجرد",
    ])
      expect(button(gone), gone).toBeUndefined();
    // Without the transfer permission nothing asks for the transfers.
    expect(
      mocks.apiRequest.mock.calls.some(([path]) =>
        String(path).startsWith("/stock-transfers"),
      ),
    ).toBe(false);
  });
});

describe("INV-01: sums on the inventory page", () => {
  it("adds a line up without stray decimals", () => {
    expect(lineTotal("3", "0.10")).toBe(0.3);
    expect(lineTotal("1.5", "33.33")).toBe(50);
    expect(lineTotal("", "10")).toBeNull();
  });

  it("leaves out what nobody counted or could not be read", () => {
    expect(countLines([water, bar], { p1: " ", p2: "4" })).toEqual([]);
    expect(countLines([water], { p1: "7,5" })).toEqual([]);
    expect(countLines([water], { p1: "0" })).toEqual([
      { productId: "p1", counted: "0", expected: "10" },
    ]);
  });

  it("names how much of a purchase is paid", () => {
    const state = (over: object) =>
      purchaseState({
        status: "RECEIVED",
        paid: "0.00",
        waiting: "0.00",
        owed: "5.00",
        ...over,
      }).en;
    expect(state({})).toBe("Not paid");
    expect(state({ paid: "1.00" })).toBe("Partly paid");
    expect(state({ owed: "0.00", waiting: "5.00" })).toBe("Payment waiting");
    expect(state({ owed: "0.00", paid: "5.00" })).toBe("Paid");
    expect(state({ status: "CANCELLED" })).toBe("Cancelled");
  });
});
