import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import { followUpError } from "./followUpShared";

// FOLLOW-UP-01: what each tab of the page does with its list: read it, read it again by itself, and say when it cannot.

type Loaded<T> = {
  data: T | null;
  error: string | null;
  reload: () => Promise<void>;
};

/**
 * Pass null as the path while there is nothing to ask for, such as a period with no end. errorOf says a refusal in the
 * person's language; another feature passes its own, kept outside the component.
 */
export function useLoaded<T>(
  path: string | null,
  isArabic: boolean,
  fallback: string,
  errorOf = followUpError,
): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!path) return;
      const mine = quiet ? asked.current : ++asked.current;
      try {
        const answer = await apiRequest<T>(path);
        if (mine !== asked.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        // A quiet reload that fails leaves what is on the screen.
        if (quiet) throw reason;
        if (mine !== asked.current) return;
        // What was asked for before, such as another period, is not the answer to this.
        setData(null);
        setError(errorOf(reason, isArabic, fallback));
      }
    },
    [path, isArabic, fallback, errorOf],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: path !== null });

  const reload = useCallback(() => load(), [load]);
  return { data, error, reload };
}
