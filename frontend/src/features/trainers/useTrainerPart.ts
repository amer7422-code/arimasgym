import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import { trainerError } from "./trainerFile";

// TRN-FILE-01: one part of the trainers' pages: it loads an address, keeps what it has while it reads it again, and
// never draws the answer of an address it has already left. A null address waits.
export function useTrainerPart<T>(path: string | null, isArabic: boolean) {
  const [answer, setAnswer] = useState<{ path: string; data: T } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!path) {
        setLoading(false);
        return;
      }
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const data = await apiRequest<T>(path);
        if (mine !== version.current) return;
        setAnswer({ path, data });
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine !== version.current) return;
        setAnswer(null);
        setError(
          trainerError(
            reason,
            isArabic,
            isArabic ? "تعذر التحميل." : "Could not load this.",
          ),
        );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [path, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !loading && path !== null });

  const reload = useCallback(() => void load(), [load]);

  return {
    data: answer && answer.path === path ? answer.data : null,
    loading,
    error,
    reload,
  };
}
