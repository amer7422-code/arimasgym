import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PhoneNavigationSetting from "./PhoneNavigationSetting";
import PhoneTabBar from "./PhoneTabBar";
import {
  choosePhoneTabs,
  phoneTabPagesKey,
  phoneTabsKey,
  type PhonePage,
} from "./phonePreference";
import { alertCountText, countSectionAlerts } from "./sectionAlerts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const PAGES: PhonePage[] = [
  { id: "home", label: "نظرة عامة", icon: "home" },
  { id: "members", label: "الأعضاء", icon: "members" },
  { id: "expiring", label: "اشتراكات تنتهي قريباً", icon: "expiring" },
  { id: "cash", label: "الصندوق والمدفوعات", icon: "cash" },
  { id: "reports", label: "التقارير", icon: "reports" },
];

let root: Root | null = null;
let view: HTMLElement;

async function show(node: ReactNode) {
  view = document.createElement("div");
  document.body.appendChild(view);
  root = createRoot(view);
  await act(async () => root?.render(node));
}

beforeEach(() => window.localStorage.clear());
afterEach(async () => {
  if (!root) return;
  await act(async () => root?.unmount());
  root = null;
  view.remove();
});

const ids = (pages: PhonePage[]) => pages.map((page) => page.id);

describe("APPLE-08 which pages stand on the phone's bar", () => {
  it("starts with the first four main pages that the role opens", () => {
    expect(ids(choosePhoneTabs(null, PAGES))).toEqual([
      "home",
      "members",
      "cash",
      "reports",
    ]);
  });

  it("keeps the person's own order, four at most, each page once", () => {
    expect(
      ids(choosePhoneTabs("cash,cash,reports,home,members,expiring", PAGES)),
    ).toEqual(["cash", "reports", "home", "members"]);
  });

  it("leaves out a page that the role lost, and goes back to the default when none is left", () => {
    expect(ids(choosePhoneTabs("payroll,members", PAGES))).toEqual(["members"]);
    expect(ids(choosePhoneTabs("payroll", PAGES))).toEqual([
      "home",
      "members",
      "cash",
      "reports",
    ]);
  });
});

describe("APPLE-08 the bar", () => {
  it("marks the open page, shows its count, and opens pages and the menu", async () => {
    const onOpen = vi.fn();
    const onMore = vi.fn();
    await show(
      <PhoneTabBar
        activeId="members"
        counts={{ cash: 2 }}
        isArabic
        onMore={onMore}
        onOpen={onOpen}
        tabs={choosePhoneTabs("home,members,cash", PAGES)}
      />,
    );
    const buttons = Array.from(view.querySelectorAll("button"));
    expect(
      buttons.map(
        (button) => button.querySelector(".phone-tab-name")?.textContent,
      ),
    ).toEqual(["الرئيسية", "الأعضاء", "الصندوق", "المزيد"]);
    expect(view.querySelector('[aria-current="page"]')?.textContent).toBe(
      "الأعضاء",
    );
    expect(buttons[2]?.querySelector(".alert-count")?.textContent).toBe("2");
    await act(async () => {
      buttons[2]?.click();
      buttons[3]?.click();
    });
    expect(onOpen).toHaveBeenCalledWith("cash");
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(buttons[3]?.dataset.elsewhere).toBeUndefined();
  });

  it('points to "More" when the open page is not on the bar', async () => {
    await show(
      <PhoneTabBar
        activeId="reports"
        counts={{}}
        isArabic
        onMore={vi.fn()}
        onOpen={vi.fn()}
        tabs={choosePhoneTabs("home", PAGES)}
      />,
    );
    expect(view.querySelector('[data-elsewhere="true"]')?.textContent).toBe(
      "المزيد",
    );
    expect(view.querySelector(".alert-count")).toBeNull();
  });
});

describe("APPLE-08 the setting", () => {
  it("swaps two pages rather than showing one of them twice", async () => {
    await show(<PhoneNavigationSetting isArabic pages={PAGES} userId="u1" />);
    const first = view.querySelectorAll("select")[0] as HTMLSelectElement;
    expect(first.value).toBe("home");
    await act(async () => {
      first.value = "cash";
      first.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(window.localStorage.getItem(phoneTabPagesKey("u1"))).toBe(
      "cash,members,home,reports",
    );
  });

  it("turns the bar off and hides its choices", async () => {
    await show(<PhoneNavigationSetting isArabic pages={PAGES} userId="u1" />);
    await act(async () => {
      view.querySelector<HTMLInputElement>('input[role="switch"]')?.click();
    });
    expect(window.localStorage.getItem(phoneTabsKey("u1"))).toBe("off");
    expect(view.querySelectorAll("select")).toHaveLength(0);
  });
});

describe("APPLE-08 the red count", () => {
  it("counts unread alerts on the page where each is dealt with", () => {
    expect(
      countSectionAlerts([
        { kind: "subscriptions.expiring", read: false },
        { kind: "subscriptions.ended", read: false },
        { kind: "subscriptions.cancel_pending", read: false },
        { kind: "cash.session_left_open", read: true },
        { kind: "something.new", read: false },
      ]),
    ).toEqual({ expiring: 2, approvals: 1 });
  });

  it("never grows past two digits", () => {
    expect(alertCountText(7)).toBe("7");
    expect(alertCountText(120)).toBe("99+");
  });
});
