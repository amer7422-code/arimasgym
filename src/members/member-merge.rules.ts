// SMALL-01: which members look like one person entered twice, and what stops a merge. Pure, so the rules are tested without
// the database.

export const DUPLICATE_REASONS = [
  "IDENTITY",
  "PHONE",
  "EMAIL",
  "NAME",
] as const;
export type DuplicateReason = (typeof DUPLICATE_REASONS)[number];

export const MERGE_BLOCKERS = [
  // One of the two is already closed by a merge.
  "ALREADY_MERGED",
  // The member who stays is not active.
  "KEEP_NOT_ACTIVE",
  // The duplicate is blocked: a merge must not be a way around it.
  "DUPLICATE_BLOCKED",
  // The duplicate owes money, or has money with the club.
  "BALANCE_NOT_ZERO",
  // A transfer or a cancel of one of their subscriptions waits for an approval.
  "PENDING_REQUEST",
  // Both have a running subscription the package policy does not allow side by side.
  "SUBSCRIPTIONS_OVERLAP",
] as const;
export type MergeBlocker = (typeof MERGE_BLOCKERS)[number];

export interface DuplicateCandidate {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  identityNumber: string | null;
  birthDate: string | null;
}

export interface DuplicatePair {
  aId: string;
  bId: string;
  reasons: DuplicateReason[];
}

/** More people than this with one value in common (a family phone, a common name) say nothing about two of them. */
const SHARED_LIMIT = 5;

/** The same name however it was typed: no marks, one form of alef, yaa and taa marbuta, and single spaces. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
}

/** The part of a number that stays the same with or without the country code. Too short a number is no clue. */
export function phoneTail(phone: string | null): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  return digits.length >= 9 ? digits.slice(-9) : null;
}

/** One key for two members, whichever was named first. */
export function pairOf(x: string, y: string): { aId: string; bId: string } {
  return x < y ? { aId: x, bId: y } : { aId: y, bId: x };
}

export const pairKey = (x: string, y: string): string => {
  const { aId, bId } = pairOf(x, y);
  return `${aId}:${bId}`;
};

// A name alone is weak: it counts only when it has two words or more, and the birth dates do not say otherwise.
function nameMatches(x: DuplicateCandidate, y: DuplicateCandidate): boolean {
  return !x.birthDate || !y.birthDate || x.birthDate === y.birthDate;
}

const WEIGHT: Record<DuplicateReason, number> = {
  IDENTITY: 8,
  PHONE: 4,
  EMAIL: 2,
  NAME: 1,
};

/** The pairs that share something, the most certain first. */
export function duplicatePairs(
  members: readonly DuplicateCandidate[],
  dismissed: ReadonlySet<string> = new Set(),
): DuplicatePair[] {
  const keys: Record<
    DuplicateReason,
    (m: DuplicateCandidate) => string | null
  > = {
    IDENTITY: (m) => m.identityNumber?.trim().toUpperCase() || null,
    PHONE: (m) => phoneTail(m.phone),
    EMAIL: (m) => m.email?.trim().toLowerCase() || null,
    NAME: (m) => {
      const name = normalizeName(m.fullName);
      return name.includes(" ") ? name : null;
    },
  };
  const found = new Map<string, DuplicatePair>();
  for (const reason of DUPLICATE_REASONS) {
    const groups = new Map<string, DuplicateCandidate[]>();
    for (const member of members) {
      const key = keys[reason](member);
      if (key) groups.set(key, [...(groups.get(key) ?? []), member]);
    }
    for (const group of groups.values()) {
      if (group.length < 2 || group.length > SHARED_LIMIT) continue;
      group.forEach((x, i) => {
        for (const y of group.slice(i + 1)) {
          if (reason === "NAME" && !nameMatches(x, y)) continue;
          const key = pairKey(x.id, y.id);
          if (dismissed.has(key)) continue;
          const pair = found.get(key) ?? { ...pairOf(x.id, y.id), reasons: [] };
          pair.reasons.push(reason);
          found.set(key, pair);
        }
      });
    }
  }
  const weight = (pair: DuplicatePair) =>
    pair.reasons.reduce((sum, reason) => sum + WEIGHT[reason], 0);
  return [...found.values()].sort((x, y) => weight(y) - weight(x));
}

export interface RunningSubscription {
  id: string;
  typeId: string | null;
  startDate: string;
  endDate: string;
}

/** Whether two lists hold subscriptions that may not run on the same days. */
export function runningOverlap(
  kept: readonly RunningSubscription[],
  moving: readonly RunningSubscription[],
  overlapByType: boolean,
): boolean {
  return moving.some((one) =>
    kept.some(
      (other) =>
        one.startDate <= other.endDate &&
        other.startDate <= one.endDate &&
        (!overlapByType || one.typeId === other.typeId),
    ),
  );
}
