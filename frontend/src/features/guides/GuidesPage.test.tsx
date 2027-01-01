// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  notify: vi.fn(),
  confirm: vi.fn(),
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
vi.mock("../../shared/screenLayout/screenLayouts", () => ({
  useScreenLayout: () => ({}),
  isShown: () => true,
  fieldShown: () => true,
}));
vi.mock("../../shared/ui/Toast", () => ({ notify: mocks.notify }));
vi.mock("../../shared/ui/ConfirmDialog", () => ({ askConfirm: mocks.confirm }));

import GuidesPage from "./GuidesPage";
import { groupGuides, safeVideo, videoSite, type Guide } from "./guidesShared";

const guide = (id: string, more: Partial<Guide> = {}): Guide => ({
  id,
  title: `شرح ${id}`,
  section: null,
  body: "الخطوة الأولى\n<b>الخطوة الثانية</b>",
  videoUrl: null,
  sortOrder: 0,
  isPublished: true,
  createdAt: "2027-01-01T08:00:00.000Z",
  updatedAt: "2027-01-02T08:00:00.000Z",
  ...more,
});
const drawer = guide("1", { title: "فتح الصندوق", section: "الاستقبال" });
const video = guide("2", {
  title: "تسجيل عضو",
  body: null,
  videoUrl: "https://www.example.com/v",
});

let root: Root | null = null;
async function show(manage: boolean, guides: Guide[]): Promise<HTMLElement> {
  mocks.apiRequest.mockImplementation(async () => ({
    guides,
    actions: { manage },
  }));
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<GuidesPage isArabic />));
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

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.apiRequest.mockReset();
  mocks.notify.mockReset();
  mocks.confirm.mockReset().mockResolvedValue(true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("SMALL-01 how-to library", () => {
  it("lets the team read and watch, and nothing more", async () => {
    const container = await show(false, [drawer, video]);
    const text = container.textContent ?? "";
    expect(text).toContain("الاستقبال");
    expect(text).toContain("شروحات أخرى");
    // The card says when it was last changed, so the buttons are what counts.
    const buttons = [...container.querySelectorAll("button")]
      .map((one) => one.textContent ?? "")
      .join(" ");
    for (const words of ["شرح جديد", "تعديل", "حذف"])
      expect(buttons).not.toContain(words);
    const link =
      container.querySelector<HTMLAnchorElement>('a[target="_blank"]');
    expect(link?.href).toBe("https://www.example.com/v");
    expect(link?.rel).toContain("noopener");
    await press("قراءة");
    // Written text is shown as it is, never as markup.
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "<b>الخطوة الثانية</b>",
    );
    expect(document.querySelector('[role="dialog"] b')).toBeNull();
  });

  it("lets the owner delete after asking, and marks what the team does not see", async () => {
    const container = await show(true, [
      { ...drawer, isPublished: false },
      video,
    ]);
    expect(container.textContent).toContain("مخفي عن الفريق");
    await press("حذف");
    expect(mocks.confirm).toHaveBeenCalled();
    expect(mocks.apiRequest).toHaveBeenCalledWith("/guides/1", {
      method: "DELETE",
    });
  });

  it("says what to do while it is empty", async () => {
    expect((await show(true, [])).textContent).toContain("لا شروحات بعد");
  });

  it("groups by section, searches the text and opens only https", () => {
    const groups = groupGuides([video, drawer], "");
    expect(groups.map((group) => group.section)).toEqual(["الاستقبال", null]);
    expect(groupGuides([video, drawer], "الخطوة")).toHaveLength(1);
    expect(safeVideo("javascript:alert(1)")).toBeNull();
    expect(safeVideo("https://example.com/a")).toBe("https://example.com/a");
    expect(videoSite("https://www.example.com/a")).toBe("example.com");
  });
});
