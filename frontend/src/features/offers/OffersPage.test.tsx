// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  notify: vi.fn(),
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
    branches: [
      { id: "b1", name: "الفرع الرئيسي" },
      { id: "b2", name: "فرع الرياض" },
    ],
    hasPermission: () => true,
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
vi.mock("../../shared/ui/ConfirmDialog", () => ({ askConfirm: mocks.confirm }));

import { ApiError } from "../../api/client";
import CouponField, { couponStops, type CouponAnswer } from "./CouponField";
import OffersPage from "./OffersPage";
import {
  cleanCode,
  couponOff,
  couponsCsv,
  filterCoupons,
  type Coupon,
} from "./offersShared";

const fresh: Coupon = {
  id: "c1",
  code: "OPEN15",
  name: "عرض الافتتاح",
  kind: "PERCENT",
  value: "15",
  currency: null,
  startsOn: null,
  endsOn: null,
  maxUses: 50,
  maxPerMember: 1,
  planIds: [],
  branchIds: [],
  combinable: false,
  isActive: true,
  note: null,
  state: "ACTIVE",
  uses: 0,
  given: [],
  actions: { edit: true, remove: true },
};
const used: Coupon = {
  ...fresh,
  id: "c2",
  code: "FRIEND",
  name: "عرض الأصدقاء",
  kind: "AMOUNT",
  value: "500.00",
  currency: "SDG",
  planIds: ["p1"],
  state: "USED_UP",
  uses: 50,
  given: [{ currency: "SDG", amount: "25000.00" }],
  actions: { edit: true, remove: false },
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
    await new Promise((done) => setTimeout(done, 0));
  });
  return container;
}
const press = (text: string) =>
  act(async () => {
    const found = [...document.querySelectorAll("button")].find((one) =>
      (one.textContent ?? "").includes(text),
    );
    if (!found) throw new Error(`no button: ${text}`);
    found.click();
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
  mocks.notify.mockReset();
  mocks.confirm.mockReset().mockResolvedValue(true);
  mocks.apiRequest.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith("/plans"))
      return [{ id: "p1", name: "شهري", isActive: true, archivedAt: null }];
    return { today: "2027-01-10", coupons: [fresh, used], currencies: ["SDG"] };
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("SMALL-01 offers", () => {
  it("lists what each coupon takes off, where, and how often it was used", async () => {
    const text = (await show(<OffersPage isArabic />)).textContent ?? "";
    for (const words of [
      "OPEN15",
      "15%",
      "كل الباقات",
      "FRIEND",
      "500.00",
      "شهري",
      "25,000.00",
      "اكتمل استخدامه",
    ])
      expect(text).toContain(words);
  });

  it("writes a new coupon and says what is missing first", async () => {
    await show(<OffersPage isArabic />);
    await press("كوبون جديد");
    await press("حفظ الكوبون");
    expect(sent()).toEqual([]);
    expect(document.body.textContent).toContain("اكتب اسماً للعرض.");
    await type("code", "new 10");
    await type("name", "عرض رمضان");
    await type("value", "10");
    await press("حفظ الكوبون");
    expect(sent()).toMatchObject([
      {
        url: "/coupons",
        method: "POST",
        body: {
          code: "NEW10",
          name: "عرض رمضان",
          kind: "PERCENT",
          value: "10",
          currency: null,
          maxUses: null,
          maxPerMember: 1,
          planIds: [],
          branchIds: [],
          combinable: false,
          isActive: true,
        },
      },
    ]);
  });

  it("deletes only a coupon that was never used", async () => {
    const container = await show(<OffersPage isArabic />);
    const deletes = [...container.querySelectorAll("button")].filter((one) =>
      (one.textContent ?? "").includes("حذف"),
    );
    // The same table may be drawn twice, for phones and for computers, but never for the used one.
    expect(
      deletes.every(
        (one) =>
          !(one.closest("tr, li, article")?.textContent ?? "").includes(
            "FRIEND",
          ),
      ),
    ).toBe(true);
    await act(async () => deletes[0]!.click());
    expect(sent()).toMatchObject([{ url: "/coupons/c1", method: "DELETE" }]);
  });

  it("leaves out what the settings hide", async () => {
    mocks.hidden.list = "export uses given";
    const text = (await show(<OffersPage isArabic />)).textContent ?? "";
    expect(text).not.toContain("تنزيل");
    expect(text).not.toContain("خُصم حتى الآن");
    expect(text).not.toContain("25,000.00");
  });

  it("finds a coupon by its code or its name, and writes the list as a file", () => {
    const all = [fresh, used];
    expect(filterCoupons(all, "open", "")).toEqual([fresh]);
    expect(filterCoupons(all, "الأصدقاء", "")).toEqual([used]);
    expect(filterCoupons(all, "", "USED_UP")).toEqual([used]);
    const file = couponsCsv(
      all,
      () => "شهري",
      () => "فرع",
      true,
    );
    expect(file.split("\n")).toHaveLength(3);
    expect(file).toContain("FRIEND");
    expect(couponOff(fresh, true)).toBe("15%");
    expect(cleanCode(" a b-1 ")).toBe("AB-1");
  });
});

describe("SMALL-01 the coupon in a sale", () => {
  const check = {
    problem: null as string | null,
    code: "OPEN15",
    name: "عرض الافتتاح",
    currency: "SDG",
    price: "9000.00",
    discount: "1350.00" as string | null,
    finalPrice: "7650.00",
  };
  async function field(code: string) {
    const answers: CouponAnswer[] = [];
    const container = await show(
      <CouponField
        branchId="b1"
        code={code}
        isArabic
        memberId="m1"
        onAnswer={(answer) => answers.push(answer)}
        onCode={() => undefined}
        planId="p1"
      />,
    );
    await act(async () => {
      await new Promise((done) => setTimeout(done, 400));
    });
    return { container, answers, last: answers.at(-1)! };
  }

  it("asks nothing without a code", async () => {
    const { last } = await field("  ");
    expect(last.state).toBe("EMPTY");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("holds the sale until the server answers, then shows the price after it", async () => {
    mocks.apiRequest.mockResolvedValue(check);
    const { answers, last, container } = await field("open 15");
    expect(sent()).toEqual([
      {
        url: "/coupons/check",
        method: "POST",
        body: {
          code: "OPEN15",
          branchId: "b1",
          planId: "p1",
          memberId: "m1",
        },
      },
    ]);
    expect(answers.some((answer) => couponStops(answer))).toBe(true);
    expect(last).toMatchObject({
      state: "YES",
      check: { finalPrice: "7650.00" },
    });
    expect(couponStops(last)).toBe(false);
    expect(container.textContent).toContain("7,650.00");
  });

  it("stops the sale on a refused code, but not when it could not be checked", async () => {
    mocks.apiRequest.mockResolvedValue({
      ...check,
      problem: "ENDED",
      discount: null,
    });
    const refused = await field("OPEN15");
    expect(couponStops(refused.last)).toBe(true);
    expect(refused.container.textContent).toContain("انتهت مدة هذا الكوبون.");
    await act(async () => root?.unmount());

    mocks.apiRequest.mockRejectedValue(new ApiError("offline", 500));
    const unknown = await field("OPEN15");
    expect(unknown.last.state).toBe("UNKNOWN");
    expect(couponStops(unknown.last)).toBe(false);
  });
});
