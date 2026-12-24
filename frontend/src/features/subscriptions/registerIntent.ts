// DASH-LOOK-01: a dashboard card can open the subscription register already filtered (ended, frozen). The card leaves the
// filters here just before it opens the page; the page takes them once, so opening the register from the menu shows all.
export type RegisterIntent = {
  status: '' | 'ACTIVE' | 'FROZEN';
  endDateFrom: string;
  endDateTo: string;
};

let waiting: RegisterIntent | null = null;

export function leaveRegisterIntent(intent: RegisterIntent): void {
  waiting = intent;
}

export function peekRegisterIntent(): RegisterIntent | null {
  return waiting;
}

export function clearRegisterIntent(): void {
  waiting = null;
}
