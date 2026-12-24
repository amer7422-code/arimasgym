// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  persistStatusSymbols,
  readStatusSymbols,
  statusSymbolsStorageKey,
} from "../iconStylePreference";
import { StatusBadge } from "./Controls";
import { EmptyState } from "./Primitives";
import {
  Monogram,
  PaymentMethodMark,
  ProgressRing,
  daysLeft,
  monogramHue,
  monogramLetters,
  ringShare,
} from "./Shapes";
import { statusSymbol } from "./statusSymbols";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (node: ReactNode) => act(() => root.render(node));

describe("symbols of states (APPLE-04)", () => {
  it("gives each state its own drawing, falls back to the tone, and leaves a grey label plain", () => {
    expect(statusSymbol("ACTIVE")).not.toBe(statusSymbol("FROZEN"));
    expect(statusSymbol("frozen")).toBe(statusSymbol("FROZEN"));
    expect(statusSymbol("SOMETHING_NEW", "danger")).toBe(
      statusSymbol(null, "danger"),
    );
    expect(statusSymbol("SOMETHING_NEW")).toBeNull();
  });

  it("shows the drawing beside the words and never in their place", () => {
    show(
      <StatusBadge status="EXPIRED" tone="danger">
        منتهي
      </StatusBadge>,
    );
    const drawing = host.querySelector("svg");
    expect(drawing?.getAttribute("class")).toContain("status-symbol");
    expect(drawing?.getAttribute("aria-hidden")).toBe("true");
    expect(host.textContent).toBe("منتهي");
    show(
      <StatusBadge icon={null} tone="info">
        إجازة
      </StatusBadge>,
    );
    expect(host.querySelector("svg")).toBeNull();
  });

  it("writes a payment method in the reader’s language, and keeps a word it does not know", () => {
    show(<PaymentMethodMark isArabic method="BANK_TRANSFER" />);
    expect(host.textContent).toBe("تحويل بنكي");
    show(<PaymentMethodMark isArabic={false} method="CHEQUE" />);
    expect(host.textContent).toBe("CHEQUE");
    expect(host.querySelector("svg")).not.toBeNull();
  });

  it("gives an empty list a drawing even when the screen chose none", () => {
    show(<EmptyState>لا توجد بيانات</EmptyState>);
    expect(host.querySelector(".empty-symbol svg")).not.toBeNull();
  });
});

describe("progress ring", () => {
  it("says the whole fact in words and draws only the part that is left", () => {
    show(
      <ProgressRing
        centre="12"
        label="الأيام المتبقية: 12 من 30"
        max={30}
        value={12}
      />,
    );
    const ring = host.querySelector('[role="img"]');
    expect(ring?.getAttribute("aria-label")).toBe("الأيام المتبقية: 12 من 30");
    expect(ring?.getAttribute("data-centre")).toBe("12");
    expect(
      host
        .querySelector(".progress-ring-value")
        ?.getAttribute("stroke-dasharray"),
    ).toBe("40 100");
  });

  it("draws no dot for nothing, and never goes past the full circle", () => {
    show(<ProgressRing centre="0" label="0" max={30} value={0} />);
    expect(host.querySelector(".progress-ring-value")).toBeNull();
    expect(ringShare(45, 30)).toBe(100);
    expect(ringShare(5, 0)).toBe(0);
    expect(ringShare(Number.NaN, 10)).toBe(0);
  });

  it("counts whole days, before, during and after the subscription", () => {
    const at = (day: number) => new Date(2026, 11, day, 23, 30);
    expect(daysLeft("2026-12-01", "2026-12-31", at(24))).toEqual({
      left: 7,
      total: 30,
    });
    expect(
      daysLeft("2026-12-01T00:00:00.000Z", "2026-12-31T00:00:00.000Z", at(31)),
    ).toEqual({ left: 0, total: 30 });
    expect(daysLeft("2027-01-10", "2027-02-09", at(24))).toEqual({
      left: 30,
      total: 30,
    });
    expect(daysLeft("2026-12-31", "2026-12-01", at(24))).toBeNull();
    expect(daysLeft("", "", at(24))).toBeNull();
  });
});

describe("name circle", () => {
  it("takes one Arabic letter or two Latin ones, and adds nothing for a screen reader to repeat", () => {
    expect(monogramLetters("سميرة محمد")).toBe("س");
    expect(monogramLetters("sara ali hassan")).toBe("SH");
    expect(monogramLetters("  ")).toBe("");
    show(<Monogram id="m-1" name="سميرة محمد" />);
    expect(host.textContent).toBe("");
    expect(host.querySelector(".monogram")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("gives the same person the same colour every time", () => {
    expect(monogramHue("member-1")).toBe(monogramHue("member-1"));
    const hues = new Set(
      Array.from({ length: 60 }, (_, index) => monogramHue(`member-${index}`)),
    );
    expect(hues.size).toBeGreaterThan(5);
    for (const hue of hues) expect(hue).toBeLessThan(8);
  });
});

describe("the switch in Settings", () => {
  it("shows the drawings until a person turns them off, on this device", () => {
    window.localStorage.clear();
    expect(readStatusSymbols("u1", window.localStorage)).toBe(true);
    persistStatusSymbols("u1", false, window.localStorage);
    expect(window.localStorage.getItem(statusSymbolsStorageKey("u1"))).toBe(
      "off",
    );
    expect(readStatusSymbols("u1", window.localStorage)).toBe(false);
    expect(readStatusSymbols("u2", window.localStorage)).toBe(true);
  });
});
