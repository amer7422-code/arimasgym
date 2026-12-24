import { useSyncExternalStore } from "react";
import type { AppIconName } from "./ui/AppIcon";

// APPLE-08: the bar of main pages at the bottom of the screen on a phone, and the red counts on page icons. Both belong to
// one person on one device, like the sidebar look, and nothing is sent to the server. Both are on until someone turns
// them off. The bar shows only pages that the person's role opens.

export type PhonePage = { id: string; label: string; icon: AppIconName };

/** Apple keeps a phone's tab bar to five. The fifth is always "More", which opens the full menu. */
export const PHONE_TAB_LIMIT = 4;

/** Where a person who chose nothing starts: the first four of these that the role opens. */
export const DEFAULT_PHONE_TABS = [
  "home",
  "members",
  "subscriptions",
  "pos",
  "cash",
  "leads",
  "staffAttendance",
  "myAttendance",
  "reports",
] as const;

const PHONE_WIDTH = "(max-width: 767px)";
const CHANGE_EVENT = "arimas:phone-preference-changed";

type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem">;

export const phoneTabsKey = (userId: string | null | undefined): string =>
  `arimas.phone-tabs:${userId ?? "anonymous"}`;
export const phoneTabPagesKey = (userId: string | null | undefined): string =>
  `arimas.phone-tab-pages:${userId ?? "anonymous"}`;
export const alertCountsKey = (userId: string | null | undefined): string =>
  `arimas.alert-counts:${userId ?? "anonymous"}`;

function read(key: string, storage: Reader): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string, storage: Writer): void {
  try {
    storage.setItem(key, value);
  } catch {
    // A full or blocked storage keeps things as they are on this visit.
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function persistPhoneTabs(
  userId: string | null | undefined,
  shown: boolean,
  storage: Writer,
): void {
  write(phoneTabsKey(userId), shown ? "on" : "off", storage);
}

export function persistPhoneTabPages(
  userId: string | null | undefined,
  pages: readonly string[],
  storage: Writer,
): void {
  write(phoneTabPagesKey(userId), pages.join(","), storage);
}

export function persistAlertCounts(
  userId: string | null | undefined,
  shown: boolean,
  storage: Writer,
): void {
  write(alertCountsKey(userId), shown ? "on" : "off", storage);
}

/**
 * The pages on the bar: the person's own choice, or the default. A page that the role no longer opens is left out, and
 * so is a page chosen twice. When nothing of the choice is left, the default comes back.
 */
export function choosePhoneTabs(
  saved: string | null,
  pages: readonly PhonePage[],
): PhonePage[] {
  const pick = (ids: readonly string[]) =>
    [...new Set(ids)]
      .map((id) => pages.find((page) => page.id === id))
      .filter((page): page is PhonePage => page !== undefined)
      .slice(0, PHONE_TAB_LIMIT);
  const own = pick(saved ? saved.split(",") : []);
  return own.length > 0 ? own : pick(DEFAULT_PHONE_TABS);
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function stored(key: string): string | null {
  try {
    return read(key, window.localStorage);
  } catch {
    return null;
  }
}

export function usePhoneTabsShown(userId: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => stored(phoneTabsKey(userId)) !== "off",
    () => true,
  );
}

export function usePhoneTabPages(
  userId: string | null | undefined,
): string | null {
  return useSyncExternalStore(
    subscribe,
    () => stored(phoneTabPagesKey(userId)),
    () => null,
  );
}

export function useAlertCountsShown(
  userId: string | null | undefined,
): boolean {
  return useSyncExternalStore(
    subscribe,
    () => stored(alertCountsKey(userId)) !== "off",
    () => true,
  );
}

function phoneQuery(): MediaQueryList | null {
  return typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
    ? window.matchMedia(PHONE_WIDTH)
    : null;
}

/** Whether the screen is as narrow as a phone. The bar is not in the page at all on a wider one. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = phoneQuery();
      media?.addEventListener("change", onChange);
      return () => media?.removeEventListener("change", onChange);
    },
    () => phoneQuery()?.matches ?? false,
    () => false,
  );
}
