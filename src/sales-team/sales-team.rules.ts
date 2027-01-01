// SALES-TEAM-01: what the team page and a handover work out. Nothing here reads the database.

/** What of a seller can be handed over. */
export const HANDOVER_PARTS = ["SUBSCRIPTIONS", "LEADS", "FOLLOW_UPS"] as const;
export type HandoverPart = (typeof HANDOVER_PARTS)[number];

/** As many sellers as one handover can be shared among. */
export const MAX_RECEIVERS = 10;

export interface Place<T> {
  rank: number;
  row: T;
}

/** The best first. Two with the same share of their target stand on the same place, and the next one after both. */
export function placesBy<T>(
  rows: readonly T[],
  of: (row: T) => { percent: number; name: string },
): Place<T>[] {
  const sorted = [...rows].sort(
    (a, b) =>
      of(b).percent - of(a).percent ||
      of(a).name.localeCompare(of(b).name, "ar"),
  );
  const places: Place<T>[] = [];
  for (const [index, row] of sorted.entries()) {
    const before = places[index - 1];
    const same = before && of(before.row).percent === of(row).percent;
    places.push({ rank: same ? before.rank : index + 1, row });
  }
  return places;
}

/**
 * Who takes each customer: one to each receiver in turn, in the order of the ids. A customer with several subscriptions
 * and follow-ups goes to one person whole.
 */
export function shareOut(
  customers: Iterable<string>,
  receivers: readonly string[],
): Map<string, string> {
  const shares = new Map<string, string>();
  for (const [index, id] of [...new Set(customers)].sort().entries()) {
    const receiver = receivers[index % receivers.length];
    if (receiver) shares.set(id, receiver);
  }
  return shares;
}

/** Lists the database takes in one go. */
export function chunksOf<T>(list: readonly T[], size = 5000): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < list.length; start += size)
    chunks.push(list.slice(start, start + size));
  return chunks;
}
