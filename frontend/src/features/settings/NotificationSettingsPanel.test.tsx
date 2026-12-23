// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock("../../api/client", () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import NotificationSettingsPanel from "./NotificationSettingsPanel";

const KINDS = [
  "subscriptions",
  "leads",
  "cash",
  "whatsapp",
  "attendance",
  "leaves",
  "followups",
  "stock",
  "payroll",
  "contracts",
  "bookings",
];
const initial = {
  kinds: KINDS.map((kind) => ({ kind, enabled: true })),
  endedLookbackDays: 3,
  whatsappFailedHours: 24,
};

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

// SET-NOTIFY-05: the notification centre's club-wide switches and limits.
describe("NotificationSettingsPanel", () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById("root")!);
    mocks.apiRequest.mockReset();
    mocks.apiRequest.mockImplementation(
      async (
        path: string,
        options?: {
          method?: string;
          body?: {
            disabledKinds: string[];
            endedLookbackDays: number;
            whatsappFailedHours: number;
          };
        },
      ) => {
        if (path !== "/notifications/settings")
          throw new Error(`Unexpected API request: ${path}`);
        if (options?.method === "PUT" && options.body) {
          const off = new Set(options.body.disabledKinds);
          return {
            kinds: KINDS.map((kind) => ({ kind, enabled: !off.has(kind) })),
            endedLookbackDays: options.body.endedLookbackDays,
            whatsappFailedHours: options.body.whatsappFailedHours,
          };
        }
        return initial;
      },
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
  });

  const switches = () =>
    Array.from(
      document.querySelectorAll<HTMLInputElement>('input[role="switch"]'),
    );
  const saveButton = () =>
    Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("حفظ"),
    ) as HTMLButtonElement;

  it("shows every kind on and the current limits", async () => {
    await act(async () => root.render(<NotificationSettingsPanel isArabic />));
    await flush();
    expect(switches()).toHaveLength(11);
    expect(switches().every((input) => input.checked)).toBe(true);
    expect(document.body.textContent).toContain(
      "العملاء المحتملون ومتابعة المبيعات",
    );
    expect(
      (
        document.querySelector(
          'input[name="endedLookbackDays"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("3");
    expect(
      (
        document.querySelector(
          'input[name="whatsappFailedHours"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("24");
  });

  it("saves the kinds turned off and the new limits", async () => {
    await act(async () => root.render(<NotificationSettingsPanel isArabic />));
    await flush();
    await act(async () => switches()[1]!.click());
    await act(async () =>
      setInput(
        document.querySelector(
          'input[name="endedLookbackDays"]',
        ) as HTMLInputElement,
        "7",
      ),
    );
    await act(async () => saveButton().click());
    await flush();
    expect(mocks.apiRequest).toHaveBeenLastCalledWith(
      "/notifications/settings",
      {
        method: "PUT",
        body: {
          disabledKinds: ["leads"],
          endedLookbackDays: 7,
          whatsappFailedHours: 24,
        },
      },
    );
    expect(switches()[1]!.checked).toBe(false);
    expect(document.querySelector('[role="status"]')?.textContent).toContain(
      "حُفظت",
    );
  });

  it("refuses a limit out of range without calling the server", async () => {
    await act(async () => root.render(<NotificationSettingsPanel isArabic />));
    await flush();
    await act(async () =>
      setInput(
        document.querySelector(
          'input[name="whatsappFailedHours"]',
        ) as HTMLInputElement,
        "200",
      ),
    );
    await act(async () => saveButton().click());
    expect(mocks.apiRequest).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "168",
    );
  });

  it("opens roles and the subscription settings from its links", async () => {
    const onOpen = vi.fn();
    await act(async () =>
      root.render(
        <NotificationSettingsPanel
          canOpenRoles
          canOpenSubscriptionSettings
          isArabic
          onOpen={onOpen}
        />,
      ),
    );
    await flush();
    const buttons = Array.from(document.querySelectorAll("button"));
    await act(async () =>
      buttons.find((b) => b.textContent?.includes("الأدوار"))!.click(),
    );
    await act(async () =>
      buttons
        .find((b) => b.textContent?.includes("قبل انتهاء الاشتراك"))!
        .click(),
    );
    expect(onOpen.mock.calls).toEqual([["roles"], ["subscriptionSettings"]]);
  });
});
