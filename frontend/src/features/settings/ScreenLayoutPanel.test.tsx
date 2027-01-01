import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SCREEN_CATALOG,
  defaultLayout,
} from "../../shared/screenLayout/screenLayouts";
import ScreenLayoutPanel from "./ScreenLayoutPanel";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  apiRequest: api.request,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  api.request.mockResolvedValue([
    { ...defaultLayout("tasks"), canManage: true },
  ]);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("the settings page of one screen", () => {
  it("offers 'required' only for the fields that can be required", async () => {
    await act(async () =>
      root.render(<ScreenLayoutPanel icon="tasks" isArabic screen="tasks" />),
    );
    const choices = Array.from(container.querySelectorAll("legend"))
      .map((legend) => legend.textContent ?? "")
      .filter((text) => text.includes("إلزامي أم اختياري"));
    expect(choices).toEqual([
      "التفاصيل: إلزامي أم اختياري",
      "من ينفذها: إلزامي أم اختياري",
      "الموعد: إلزامي أم اختياري",
    ]);
    // The others can still be hidden.
    const switches = container.querySelectorAll(
      "fieldset:first-of-type [role='switch']",
    );
    expect(switches).toHaveLength(
      Object.keys(SCREEN_CATALOG.tasks?.fields ?? {}).length,
    );
  });
});
