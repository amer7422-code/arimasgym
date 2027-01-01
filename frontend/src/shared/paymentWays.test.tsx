// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), notify: vi.fn() }));
vi.mock("../api/client", () => ({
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
vi.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({
    branchId: "b1",
    branches: [{ id: "b1", name: "الفرع الرئيسي" }],
  }),
}));
vi.mock("./ui/Toast", () => ({ notify: mocks.notify }));

import PaymentMethodsSettingsPanel from "../features/settings/PaymentMethodsSettingsPanel";
import {
  PAYMENT_WAYS,
  paymentWays,
  usePaymentWays,
  type PaymentWay,
  type PaymentWayRule,
} from "./paymentWays";

const rule = (
  method: PaymentWay,
  enabled = true,
  referenceRequired = false,
): PaymentWayRule => ({ method, enabled, referenceRequired });
const some = [
  rule("CASH", false),
  rule("CARD"),
  rule("BANK_TRANSFER", true, true),
  rule("MOBILE_WALLET", false),
];

let root: Root;
let host: HTMLDivElement;
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.apiRequest.mockReset();
  mocks.notify.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("SMALL-01 payment ways", () => {
  it("offers what is on, and starts with the first of them", () => {
    const ways = paymentWays(some);
    expect(ways.on).toEqual(["CARD", "BANK_TRANSFER"]);
    expect(ways.first).toBe("CARD");
    expect(ways.isOn("CASH")).toBe(false);
  });

  it("asks for a reference only on a payment that is sent", () => {
    const ways = paymentWays(some);
    const line = (method: PaymentWay, amount: string, reference = "") => ({
      method,
      amount,
      reference,
    });
    expect(ways.missesReference([line("BANK_TRANSFER", "10.00")])).toBe(true);
    expect(ways.missesReference([line("BANK_TRANSFER", "10.00", "T1")])).toBe(
      false,
    );
    expect(ways.missesReference([line("BANK_TRANSFER", "")])).toBe(false);
    expect(ways.missesReference([line("CARD", "10.00")])).toBe(false);
  });

  it("changes a way that is off and leaves the rest alone", () => {
    const ways = paymentWays(some);
    const card = { method: "CARD" as const, amount: "5.00", reference: "" };
    expect(ways.keepAllowed([card])).toBeNull();
    expect(
      ways.keepAllowed([{ ...card, method: "CASH" as const }, card]),
    ).toEqual([card, card]);
  });

  it("shows all four until the branch's answer arrives, and when it cannot be read", async () => {
    const seen: PaymentWay[][] = [];
    function Probe({ branchId }: { branchId: string }) {
      seen.push(usePaymentWays(branchId).on);
      return null;
    }
    mocks.apiRequest.mockResolvedValueOnce({ branchId: "b1", methods: some });
    await act(async () => root.render(<Probe branchId="b1" />));
    await settle();
    expect(seen[0]).toEqual([...PAYMENT_WAYS]);
    expect(seen.at(-1)).toEqual(["CARD", "BANK_TRANSFER"]);
    mocks.apiRequest.mockRejectedValueOnce(new Error("offline"));
    await act(async () => root.render(<Probe branchId="b2" />));
    await settle();
    expect(seen.at(-1)).toEqual([...PAYMENT_WAYS]);
  });
});

describe("SMALL-01 payment methods in Settings", () => {
  const answer = (methods: PaymentWayRule[], manage = true) => ({
    branchId: "b1",
    methods,
    actions: { manage },
  });
  const switches = () => [
    ...host.querySelectorAll<HTMLElement>('[role="switch"]'),
  ];
  const saveButton = () =>
    [...host.querySelectorAll("button")].find(
      (one) => one.textContent?.includes("Save the payment methods"),
    );

  it("saves the branch's ways", async () => {
    const all = PAYMENT_WAYS.map((method) => rule(method));
    mocks.apiRequest.mockResolvedValue(answer(all));
    await act(async () =>
      root.render(<PaymentMethodsSettingsPanel isArabic={false} />),
    );
    await settle();
    // Four ways, and a reference for the three that are not cash.
    expect(switches()).toHaveLength(7);
    await act(async () => switches()[1]!.click());
    await act(async () => saveButton()!.click());
    const put = mocks.apiRequest.mock.calls.find(
      ([, options]) => options?.method === "PUT",
    );
    expect(put?.[1].body).toEqual({
      branchId: "b1",
      methods: all.map((one) =>
        one.method === "CARD" ? { ...one, enabled: false } : one,
      ),
    });
    expect(mocks.notify).toHaveBeenCalled();
  });

  it("keeps at least one way on, and only shows them to whoever may not change them", async () => {
    mocks.apiRequest.mockResolvedValue(
      answer(PAYMENT_WAYS.map((method) => rule(method, method === "CASH"))),
    );
    await act(async () =>
      root.render(<PaymentMethodsSettingsPanel isArabic={false} />),
    );
    await settle();
    await act(async () => switches()[0]!.click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Keep at least one",
    );
    expect(saveButton()?.disabled).toBe(true);

    mocks.apiRequest.mockResolvedValue(
      answer(
        PAYMENT_WAYS.map((method) => rule(method)),
        false,
      ),
    );
    await act(async () =>
      root.render(<PaymentMethodsSettingsPanel isArabic key="other" />),
    );
    await settle();
    expect(host.textContent).toContain("طرق الدفع");
    expect(host.textContent).not.toContain("حفظ طرق الدفع");
  });
});
