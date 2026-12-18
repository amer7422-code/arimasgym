import type { Dispatch, SetStateAction } from 'react';

// LIVE-SYNC-01: show a change at once and undo it if the server refuses.
// Used only for small reversible changes that touch no money and no entry at the door (marking an alert
// read, archiving or restoring a record). Payments, sales, refunds, payroll and check-ins keep waiting
// for the server's answer, because showing them done before the server agrees would show staff
// something that may not have happened.
//
// The undo is a function of the state at the time of the refusal (not a saved copy), so a background
// refresh that arrived in between is kept.

export async function runOptimistic<S>(
  setState: Dispatch<SetStateAction<S>>,
  apply: (current: S) => S,
  revert: (current: S) => S,
  commit: () => Promise<unknown>,
): Promise<boolean> {
  setState(apply);
  try {
    await commit();
    return true;
  } catch (error) {
    setState(revert);
    throw error;
  }
}
