// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppearanceSelector from "./AppearanceSelector";
import {
  APPEARANCE_STORAGE_KEY,
  persistAppearance,
  readAppearance,
  shownAppearance,
  startAppearance,
} from "./appearance";
import { windowTitle } from "./windowTitle";

let stop: (() => void) | null = null;
let deviceChanged: () => void = () => undefined;
let deviceIsDark = false;

beforeEach(() => {
  window.localStorage.clear();
  deviceIsDark = false;
  document.head.innerHTML = '<meta name="theme-color" content="#f8fafc">';
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return deviceIsDark;
    },
    addEventListener: (_: string, listener: () => void) => {
      deviceChanged = listener;
    },
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  stop?.();
  stop = null;
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete document.documentElement.dataset.appearance;
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const shown = () => document.documentElement.dataset.appearance;
const bar = () =>
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

describe("light or dark (APPLE-03)", () => {
  it("follows the device until a person chooses, and ignores a stored word it does not know", () => {
    expect(readAppearance({ getItem: () => null })).toBe("auto");
    expect(readAppearance({ getItem: () => "sepia" })).toBe("auto");
    expect(readAppearance({ getItem: () => "dark" })).toBe("dark");
    expect(
      readAppearance({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe("auto");
    expect(shownAppearance("auto", true)).toBe("dark");
    expect(shownAppearance("auto", false)).toBe("light");
    expect(shownAppearance("light", true)).toBe("light");
    expect(shownAppearance("dark", false)).toBe("dark");
  });

  it("turns dark in the evening with the device, and keeps the light look a person asked for", () => {
    stop = startAppearance();
    expect(shown()).toBe("light");
    deviceIsDark = true;
    deviceChanged();
    expect(shown()).toBe("dark");
    expect(bar()).toBe("#000000");
    persistAppearance("light", window.localStorage);
    expect(shown()).toBe("light");
    expect(bar()).toBe("#f8fafc");
  });

  it("leaves the browser bar light where the colour style has no dark look", () => {
    document.body.innerHTML = '<div data-accent-mode="club"></div>';
    deviceIsDark = true;
    stop = startAppearance();
    expect(bar()).toBe("#f8fafc");
  });
});

describe("appearance selector", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));
  const pressed = () =>
    host.querySelector('[aria-pressed="true"]')?.textContent;

  it("offers three looks, marks the chosen one and keeps it on this device", () => {
    act(() => root.render(<AppearanceSelector isArabic />));
    expect(
      [...host.querySelectorAll("button")].map((button) => button.textContent),
    ).toEqual(["تلقائي", "فاتح", "داكن"]);
    expect(pressed()).toBe("تلقائي");
    act(() => host.querySelectorAll("button")[2]?.click());
    expect(pressed()).toBe("داكن");
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");
    expect(host.querySelector('[role="note"]')).toBeNull();
  });

  it("says when the colour style has no dark look", () => {
    act(() =>
      root.render(<AppearanceSelector isArabic={false} liquidActive={false} />),
    );
    expect(host.querySelector('[role="note"]')?.textContent).toContain(
      "liquid glass",
    );
  });
});

describe("the title of the window", () => {
  it("names the open page, then the club", () => {
    expect(windowTitle("members", "الأعضاء", "Optimum", true)).toBe(
      "الأعضاء · Optimum",
    );
    expect(windowTitle("home", undefined, undefined, true)).toBe(
      "نظرة عامة · ARIMAS GYM",
    );
    expect(windowTitle("services", undefined, " ", false)).toBe(
      "Services · ARIMAS GYM",
    );
    expect(windowTitle("unknown", undefined, undefined, true)).toBe(
      "ARIMAS GYM",
    );
  });
});
