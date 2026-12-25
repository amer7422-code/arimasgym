import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import type { MyRecords } from "./peopleShared";

// HR-PEOPLE-09: the signed-in person's own records. The line at the top of the app and the list on "My attendance" read
// one copy, so confirming something in one place clears it in the other.

let current: MyRecords | null = null;
let owner: string | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const tell = () => listeners.forEach((listener) => listener());

export function reloadMyRecords(): Promise<void> {
  const asked = owner;
  loading ??= apiRequest<MyRecords>("/hr/my-records")
    .then((answer) => {
      if (asked !== owner) return;
      current = answer;
      tell();
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Null until it loads, and for an account that has none (the kiosk). */
export function useMyRecords(userId: string | null): MyRecords | null {
  const [, draw] = useState(0);
  useEffect(() => {
    const listener = () => draw((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  useEffect(() => {
    if (!userId) return;
    // Another person signed in on this device: nothing of the last one is shown.
    if (owner !== userId) {
      owner = userId;
      current = null;
      loading = null;
      tell();
    }
    // The page itself says when it cannot load; the line at the top just stays away.
    reloadMyRecords().catch(() => undefined);
  }, [userId]);
  return userId !== null && owner === userId ? current : null;
}
