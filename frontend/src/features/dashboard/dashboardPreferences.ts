// The dashboard layout each user keeps in this browser: which sections and cards show, and in which order.

/** Everything a dashboard card or button can open. */
export type Destination =
  | 'memberCreate'
  | 'members'
  | 'subscriptions'
  | 'plans'
  | 'staffUsers'
  | 'leads'
  | 'pos'
  | 'cash'
  | 'invoices'
  | 'audit'
  | 'reports'
  // REP-LISTS-01: opened from the overdue instalments bar, not from a card.
  | 'reportLists'
  | 'import'
  | 'administration'
  | 'services'
  | 'serviceBookings'
  | 'expiring';

export type QuickActionId =
  | Exclude<Destination, 'memberCreate' | 'reportLists'>
  | 'endedSubscriptions'
  | 'frozenSubscriptions';

/** glance: the revenue card. shortcuts: the coloured buttons. quick: the cards. alerts: the notifications panel. */
export type WidgetId =
  'glance' | 'shortcuts' | 'quick' | 'alerts' | 'summary' | 'attendance';

// DASH-LOOK-01: the order of the owner's picture, then the sections the dashboard already had.
export const WIDGET_IDS: WidgetId[] = [
  'glance',
  'shortcuts',
  'quick',
  'alerts',
  'summary',
  'attendance',
];
export const QUICK_ACTION_IDS: QuickActionId[] = [
  'members',
  'subscriptions',
  'plans',
  'endedSubscriptions',
  'frozenSubscriptions',
  'leads',
  'pos',
  'cash',
  'invoices',
  'staffUsers',
  'services',
  'serviceBookings',
  'expiring',
  'reports',
  'audit',
  'import',
  'administration',
];

// The default orders before DASH-LOOK-01. The page saves its order on every visit, so a user who never moved anything
// has these stored; they get the new default, while an order somebody chose is kept.
const OLD_WIDGET_ORDER = ['attendance', 'summary', 'quick'];
const OLD_QUICK_ORDER = [
  'members',
  'leads',
  'pos',
  'cash',
  'invoices',
  'audit',
  'reports',
  'import',
  'administration',
  'services',
  'serviceBookings',
  'expiring',
];

const sameOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

function known<T extends string>(saved: unknown, ids: readonly T[]): T[] {
  return Array.isArray(saved)
    ? [...new Set(saved.filter((id): id is T => ids.includes(id as T)))]
    : [];
}

export function widgetOrderFrom(saved: unknown): WidgetId[] {
  const order = known(saved, WIDGET_IDS);
  if (!order.length || sameOrder(order, OLD_WIDGET_ORDER))
    return [...WIDGET_IDS];
  const added = WIDGET_IDS.filter((id) => !order.includes(id));
  // The revenue card and the buttons open the page, also above an order the user arranged before they existed.
  const top: WidgetId[] = added.filter(
    (id) => id === 'glance' || id === 'shortcuts',
  );
  return [...top, ...order, ...added.filter((id) => !top.includes(id))];
}

export function quickOrderFrom(saved: unknown): QuickActionId[] {
  const order = known(saved, QUICK_ACTION_IDS);
  if (!order.length || sameOrder(order, OLD_QUICK_ORDER))
    return [...QUICK_ACTION_IDS];
  return [...order, ...QUICK_ACTION_IDS.filter((id) => !order.includes(id))];
}

/** Puts a new order of the shown items back into the full order; hidden items keep their places. */
export function mergeShownOrder<T>(
  full: readonly T[],
  shown: readonly T[],
): T[] {
  const next = [...shown];
  return full.map((id) => (shown.includes(id) ? (next.shift() as T) : id));
}

export function shownFrom<T extends string>(
  saved: unknown,
  ids: readonly T[],
): Record<T, boolean> {
  const values = (saved && typeof saved === 'object' ? saved : {}) as Partial<
    Record<T, unknown>
  >;
  return Object.fromEntries(
    ids.map((id) => [id, values[id] !== false]),
  ) as Record<T, boolean>;
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
  } catch {
    return null;
  }
}

export const widgetsKey = (userId: string) =>
  `arimas.dashboard.widgets.v1.${userId}`;
export const quickShownKey = (userId: string) =>
  `arimas.dashboard.quick-actions.v1.${userId}`;
export const quickOrderKey = (userId: string) =>
  `arimas.dashboard.quick-actions-order.v1.${userId}`;

export function readWidgetPreferences(userId: string | undefined): {
  order: WidgetId[];
  visible: Record<WidgetId, boolean>;
} {
  const saved = (userId ? readJson(widgetsKey(userId)) : null) as {
    order?: unknown;
    visible?: unknown;
  } | null;
  return {
    order: widgetOrderFrom(saved?.order),
    visible: shownFrom(saved?.visible, WIDGET_IDS),
  };
}

export function readQuickActionOrder(
  userId: string | undefined,
): QuickActionId[] {
  return quickOrderFrom(userId ? readJson(quickOrderKey(userId)) : null);
}

export function readQuickActionPreferences(
  userId: string | undefined,
): Record<QuickActionId, boolean> {
  return shownFrom(
    userId ? readJson(quickShownKey(userId)) : null,
    QUICK_ACTION_IDS,
  );
}
