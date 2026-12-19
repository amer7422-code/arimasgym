/**
 * UI-DS-07 first-party, in-session interaction metrics.
 *
 * This is intentionally separate from domain events, audit records and the backend outbox.
 * It never persists or transmits data. Event payloads contain only fixed event names and
 * low-cardinality screen identifiers; never identities, branch/member/lead IDs, free text,
 * contact details, amounts, payment references, tokens or permission decisions.
 */
export const UI_ANALYTICS_EVENT = 'arimas:ui-analytics';

export type UiAnalyticsEventName =
  | 'screen_viewed'
  | 'navigation_selected'
  | 'lead_created'
  | 'lead_converted'
  | 'member_created'
  | 'subscription_sold'
  | 'pos_sale_completed';

export type UiAnalyticsProperties =
  | { screen: string }
  | Record<string, never>;

export type UiAnalyticsEvent = {
  name: UiAnalyticsEventName;
  occurredAt: string;
  properties: UiAnalyticsProperties;
};

const counts: Record<UiAnalyticsEventName, number> = {
  screen_viewed: 0,
  navigation_selected: 0,
  lead_created: 0,
  lead_converted: 0,
  member_created: 0,
  subscription_sold: 0,
  pos_sale_completed: 0,
};
const emittedKeys = new Set<string>();

/**
 * Records a coarse-grained UI event in this tab's memory and notifies same-page listeners.
 * Optional dedupe keys are used only in memory and are never included in the event payload.
 */
export function trackUiEvent(
  name: UiAnalyticsEventName,
  properties: UiAnalyticsProperties = {},
  dedupeKey?: string,
): boolean {
  if (dedupeKey) {
    const key = `${name}:${dedupeKey}`;
    if (emittedKeys.has(key)) return false;
    emittedKeys.add(key);
  }

  counts[name] += 1;
  if (typeof window !== 'undefined') {
    const detail: UiAnalyticsEvent = {
      name,
      occurredAt: new Date().toISOString(),
      properties,
    };
    window.dispatchEvent(new CustomEvent<UiAnalyticsEvent>(UI_ANALYTICS_EVENT, { detail }));
  }
  return true;
}

/** Returns a copy of aggregate counts for the current in-memory tab session. */
export function getUiAnalyticsSnapshot(): Readonly<Record<UiAnalyticsEventName, number>> {
  return { ...counts };
}

/** Clears in-memory counters and dedupe keys. Intended for deterministic tests. */
export function resetUiAnalyticsForTests(): void {
  for (const name of Object.keys(counts) as UiAnalyticsEventName[]) counts[name] = 0;
  emittedKeys.clear();
}

/**
 * Shared POS completion entry point for direct sales and idempotency recovery.
 * Both paths pass the server's sale ID so the same confirmed sale counts once per tab.
 */
export function trackPosSaleCompleted(saleId: string): boolean {
  return trackUiEvent('pos_sale_completed', {}, saleId);
}
