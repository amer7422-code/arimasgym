import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import { accountingError } from "./accountingShared";

// ACC-02: one read of the accounting section. While a new page or other filters load, the answer before stays on screen; an
// answer of another group (another statement, another branch) never does, because it is not the same thing.
type Read = {
  /** What the answer is about. */
  group: string;
  /** Null waits: something the path needs is not known yet. */
  path: string | null;
  isArabic: boolean;
  /** Said when the server gives no reason. */
  fallback: string;
  /** A form is open or a step is running, so nothing moves under it. */
  paused?: boolean;
};

export type Loaded<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
};

export function useAccounting<T>({
  group,
  path,
  isArabic,
  fallback,
  paused = false,
}: Read): Loaded<T> {
  const [answer, setAnswer] = useState<{ group: string; data: T } | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet: boolean) => {
      const mine = quiet ? version.current : ++version.current;
      if (!path) {
        setLoading(false);
        return;
      }
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const data = await apiRequest<T>(path);
        if (mine !== version.current) return;
        setAnswer({ group, data });
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(accountingError(reason, isArabic, fallback));
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [group, path, isArabic, fallback],
  );

  useEffect(() => {
    void load(false);
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading && !paused });

  const reload = useCallback(() => load(false), [load]);
  return {
    data: answer?.group === group ? answer.data : null,
    loading,
    error,
    reload,
  };
}
