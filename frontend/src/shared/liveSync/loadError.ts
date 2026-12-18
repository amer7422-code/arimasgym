import type { Dispatch, MutableRefObject, SetStateAction } from 'react';

// LIVE-SYNC-01: after a quiet reload succeeds, the "could not load" message it replaces goes away, but a
// message about a refused change (a failed refund, a refused save) stays until the staff member acts.
// A screen keeps the text of its last load failure in a ref and calls this on a quiet success.
export function clearLoadError(setError: Dispatch<SetStateAction<string | null>>, loadError: MutableRefObject<string | null>): void {
  const message = loadError.current;
  if (message === null) return;
  loadError.current = null;
  setError((current) => (current === message ? null : current));
}
