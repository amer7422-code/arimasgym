// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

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
      { id: "b1", code: "B1", name: "الفرع الرئيسي" },
      { id: "b2", code: "B2", name: "فرع دبي" },
    ],
    hasPermission: () => true,
  }),
}));

import MemberEntrySettingsPanel from "./MemberEntrySettingsPanel";

const rows: Record<
  string,
  {
    branchId: string;
    currency: string;
    debtMode: string;
    debtAllowance: string;
  }
> = {
  b1: {
    branchId: "b1",
    currency: "SDG",
    debtMode: "BLOCK",
    debtAllowance: "0.00",
  },
  b2: {
    branchId: "b2",
    currency: "AED",
    debtMode: "WARN",
    debtAllowance: "200.00",
  },
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(
    async (
      path: string,
      init?: {
        method?: string;
        body?: { branchId: string; debtAllowance: string };
      },
    ) => {
      if (path.startsWith("/entry-settings?") && !init)
        return rows[
          new URLSearchParams(path.split("?")[1]).get("branchId") ?? ""
        ];
      if (path === "/entry-settings" && init?.method === "PUT") {
        const body = init.body!;
        return {
          ...rows[body.branchId],
          ...body,
          debtAllowance: Number(body.debtAllowance).toFixed(2),
        };
      }
      throw new Error(`unexpected ${path}`);
    },
  );
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function setValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function setSelect(select: HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    "value",
  )?.set?.call(select, value);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

async function mount(onOpen = vi.fn()) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <MemberEntrySettingsPanel
        canOpenPolicies
        canOpenRoles
        isArabic
        onOpen={onOpen}
      />,
    ),
  );
  return container;
}

const button = (view: HTMLElement, text: string) =>
  Array.from(view.querySelectorAll("button")).find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement;
const radio = (view: HTMLElement, value: string) =>
  view.querySelector(
    `input[name="debtMode"][value="${value}"]`,
  ) as HTMLInputElement;
const allowance = (view: HTMLElement) =>
  view.querySelector('input[name="debtAllowance"]') as HTMLInputElement;

describe("Settings → Reception and sales → Entry rule for members who owe money", () => {
  it("starts on the current rule and saves a warning with an allowance", async () => {
    const view = await mount();
    expect(radio(view, "BLOCK").checked).toBe(true);
    expect(allowance(view).value).toBe("0.00");
    expect(view.textContent).toContain("المبلغ المسموح به (SDG)");

    await act(async () => radio(view, "WARN").click());
    await act(async () => setValue(allowance(view), "500"));
    await act(async () => button(view, "حفظ").click());

    const put = mocks.apiRequest.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(put?.[1].body).toEqual({
      branchId: "b1",
      debtMode: "WARN",
      debtAllowance: "500",
    });
    expect(allowance(view).value).toBe("500.00");
    expect(view.textContent).toContain("حُفظت قاعدة الفرع الرئيسي.");
  });

  it("loads each branch with its own rule and currency", async () => {
    const view = await mount();
    await act(async () =>
      setSelect(
        view.querySelector('select[name="branchId"]') as HTMLSelectElement,
        "b2",
      ),
    );
    expect(radio(view, "WARN").checked).toBe(true);
    expect(allowance(view).value).toBe("200.00");
    expect(view.textContent).toContain("(AED)");
  });

  it("refuses an amount that is not a number before sending", async () => {
    const view = await mount();
    await act(async () => setValue(allowance(view), "5,00"));
    await act(async () => button(view, "حفظ").click());
    expect(
      mocks.apiRequest.mock.calls.some(([, init]) => init?.method === "PUT"),
    ).toBe(false);
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      "بالأرقام",
    );
  });

  it("opens membership policies and roles", async () => {
    const onOpen = vi.fn();
    const view = await mount(onOpen);
    await act(async () => button(view, "سياسات العضوية").click());
    await act(async () => button(view, "من يغيّر هذه القاعدة").click());
    expect(onOpen.mock.calls.map(([link]) => link)).toEqual([
      "policies",
      "roles",
    ]);
  });
});
