import { localMidnightUtc, todayIn } from '../common/dates';

// WA-003: the rules that keep a number linked by QR from looking like a bulk sender: quiet hours, a random gap
// between two messages, and a daily limit counted from local midnight.

export interface SendRules {
  timezone: string;
  quietStartHour: number;
  quietEndHour: number;
  minGapSeconds: number;
  maxGapSeconds: number;
}

export const DEFAULT_SEND_RULES: SendRules = {
  timezone: 'Africa/Khartoum',
  quietStartHour: 22,
  quietEndHour: 8,
  minGapSeconds: 20,
  maxGapSeconds: 60,
};

export function localHour(now: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit' }).format(now);
  return Number(hour) % 24;
}

// Quiet hours run from start (inclusive) to end (exclusive) and may cross midnight. Equal hours mean none.
// WA-005: defaults of the scheduled automatic messages' timing, as in the migration.
export const AUTOMATION_TIMING_DEFAULTS = { expiryReminderDays: 3, winBackDays: 7, inactiveDays: 14, automationHour: 10 } as const;

export function isQuietHour(now: Date, rules: Pick<SendRules, 'timezone' | 'quietStartHour' | 'quietEndHour'>): boolean {
  const { quietStartHour: start, quietEndHour: end } = rules;
  if (start === end) return false;
  const hour = localHour(now, rules.timezone);
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

// A whole number of milliseconds between min and max seconds; random is injectable for tests.
export function randomGapMs(rules: Pick<SendRules, 'minGapSeconds' | 'maxGapSeconds'>, random: () => number = Math.random): number {
  const min = rules.minGapSeconds * 1000;
  const max = Math.max(min, rules.maxGapSeconds * 1000);
  return min + Math.floor(random() * (max - min + 1));
}

export function startOfLocalDay(now: Date, timeZone: string): Date {
  return localMidnightUtc(todayIn(timeZone, now), timeZone);
}

// After a failed send the message waits 1 then 5 minutes; the third failure is final.
export const MAX_SEND_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [60_000, 300_000];

export function retryDelayMs(attempts: number): number | null {
  if (attempts >= MAX_SEND_ATTEMPTS) return null;
  return RETRY_DELAYS_MS[attempts - 1] ?? RETRY_DELAYS_MS[0];
}
