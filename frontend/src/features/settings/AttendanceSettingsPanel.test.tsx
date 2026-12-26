// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  permissions: new Set<string>([
    "hr.shifts.manage",
    "hr.shifts.read",
    "hr.leaves.read",
    "hr.permits.approve",
  ]),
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
      { id: "b1", code: "B1", name: "الفرع الرئيسي" },
      { id: "b2", code: "B2", name: "فرع المعادي" },
    ],
    hasPermission: (p: string) => mocks.permissions.has(p),
  }),
}));

import AttendanceSettingsPanel from "./AttendanceSettingsPanel";

const rows: Record<
  string,
  {
    branchId: string;
    lateGraceMinutes: number;
    earlyLeaveGraceMinutes: number;
    weekStartsOn: number;
    permitMaxMinutes: number | null;
    permitsPerMonth: number | null;
    swapNoticeHours: number;
  }
> = {
  b1: {
    branchId: "b1",
    lateGraceMinutes: 10,
    earlyLeaveGraceMinutes: 10,
    weekStartsOn: 6,
    permitMaxMinutes: null,
    permitsPerMonth: 4,
    swapNoticeHours: 12,
  },
  b2: {
    branchId: "b2",
    lateGraceMinutes: 5,
    earlyLeaveGraceMinutes: 15,
    weekStartsOn: 0,
    permitMaxMinutes: 120,
    permitsPerMonth: null,
    swapNoticeHours: 0,
  },
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(
    async (
      path: string,
      init?: { method?: string; body?: { branchId: string } },
    ) => {
      if (path.startsWith("/hr/shifts/settings?") && !init)
        return rows[
          new URLSearchParams(path.split("?")[1]).get("branchId") ?? ""
        ];
      if (path === "/hr/shifts/settings" && init?.method === "PUT")
        return { ...rows[init.body!.branchId], ...init.body };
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
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function setSelect(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    "value",
  )?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

async function mount(onOpen = vi.fn()) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<AttendanceSettingsPanel isArabic onOpen={onOpen} />),
  );
  return container;
}

const saveButton = (view: HTMLElement) =>
  Array.from(view.querySelectorAll("button")).find(
    (b) => b.textContent === "حفظ",
  ) as HTMLButtonElement;

describe("Settings → Staff and access → Attendance and shifts", () => {
  it("loads the current branch and saves its minutes and first day", async () => {
    const view = await mount();
    expect(
      (view.querySelector('input[name="lateGraceMinutes"]') as HTMLInputElement)
        .value,
    ).toBe("10");
    expect(
      (view.querySelector('select[name="weekStartsOn"]') as HTMLSelectElement)
        .value,
    ).toBe("6");

    await act(async () => {
      setValue(
        view.querySelector(
          'input[name="lateGraceMinutes"]',
        ) as HTMLInputElement,
        "15",
      );
    });
    await act(async () => {
      setSelect(
        view.querySelector('select[name="weekStartsOn"]') as HTMLSelectElement,
        "0",
      );
    });
    await act(async () => {
      saveButton(view).click();
    });

    const put = mocks.apiRequest.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(put?.[1].body).toEqual({
      branchId: "b1",
      lateGraceMinutes: 15,
      earlyLeaveGraceMinutes: 10,
      weekStartsOn: 0,
      permitMaxMinutes: null,
      permitsPerMonth: 4,
      swapNoticeHours: 12,
    });
    expect(view.textContent).toContain("حُفظت إعدادات الفرع الرئيسي.");
  });

  it("switches branch and loads that branch’s own values", async () => {
    const view = await mount();
    await act(async () => {
      setSelect(
        view.querySelector('select[name="branchId"]') as HTMLSelectElement,
        "b2",
      );
    });
    expect(
      (
        view.querySelector(
          'input[name="earlyLeaveGraceMinutes"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("15");
  });

  it("refuses minutes outside 0 to 120 before sending", async () => {
    const view = await mount();
    await act(async () => {
      setValue(
        view.querySelector(
          'input[name="earlyLeaveGraceMinutes"]',
        ) as HTMLInputElement,
        "200",
      );
    });
    await act(async () => {
      saveButton(view).click();
    });
    expect(
      mocks.apiRequest.mock.calls.some(([, init]) => init?.method === "PUT"),
    ).toBe(false);
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      "من 0 إلى 120",
    );
  });

  it("saves the limits of permits and the notice for swaps, where empty means no limit", async () => {
    const view = await mount();
    const field = (name: string) =>
      view.querySelector(`input[name="${name}"]`) as HTMLInputElement;
    expect(field("permitMaxMinutes").value).toBe("");
    expect(field("permitMaxMinutes").placeholder).toBe("بلا حد");
    await act(async () => setValue(field("permitMaxMinutes"), "3"));
    await act(async () => saveButton(view).click());
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      "من 5 إلى 720",
    );
    expect(
      mocks.apiRequest.mock.calls.some(([, init]) => init?.method === "PUT"),
    ).toBe(false);

    await act(async () => setValue(field("permitMaxMinutes"), "90"));
    await act(async () => setValue(field("permitsPerMonth"), ""));
    await act(async () => setValue(field("swapNoticeHours"), "24"));
    await act(async () => saveButton(view).click());
    const put = mocks.apiRequest.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(put?.[1].body).toMatchObject({
      permitMaxMinutes: 90,
      permitsPerMonth: null,
      swapNoticeHours: 24,
    });
  });

  it("links to shift templates, leave and shift requests", async () => {
    const onOpen = vi.fn();
    const view = await mount(onOpen);
    await act(async () => {
      (
        Array.from(view.querySelectorAll("button")).find((b) =>
          b.textContent?.includes("قوالب الورديات"),
        ) as HTMLButtonElement
      ).click();
    });
    await act(async () => {
      (
        Array.from(view.querySelectorAll("button")).find((b) =>
          b.textContent?.includes("الإجازات وأنواعها"),
        ) as HTMLButtonElement
      ).click();
    });
    await act(async () => {
      (
        Array.from(view.querySelectorAll("button")).find((b) =>
          b.textContent?.includes("طلبات الورديات"),
        ) as HTMLButtonElement
      ).click();
    });
    expect(onOpen.mock.calls).toEqual([
      ["shiftTemplates"],
      ["staffLeaves"],
      ["shiftRequests"],
    ]);
  });
});
