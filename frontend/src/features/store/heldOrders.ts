import type { DiscountType, MemberOption, PaymentMethod } from './posApi';

// Held (parked) carts: a cashier sets a cart aside and resumes it later on the same device.
// A held cart is not a sale: no invoice, payment or stock change exists until it is resumed and sold, and
// the server prices it again at that moment. So it is kept in this browser only, per branch.
export type HeldLine = { productId: string; name: string; quantity: string };

export type HeldOrder = {
  id: string;
  heldAt: string;
  heldBy: { id: string; name: string | null };
  lines: HeldLine[];
  member: MemberOption | null;
  discount: { type: DiscountType; value: string } | null;
  method: PaymentMethod;
  reference: string;
};

export type HeldOrdersRead = { orders: HeldOrder[]; unreadable: boolean };

export const MAX_HELD_ORDERS = 20;

const VERSION = 1;

export function heldOrdersStorageKey(branchId: string): string {
  return `arimas.pos.held-orders:${branchId}`;
}

function isHeldOrder(value: unknown): value is HeldOrder {
  if (!value || typeof value !== 'object') return false;
  const order = value as Partial<HeldOrder>;
  return typeof order.id === 'string' && typeof order.heldAt === 'string' && Boolean(order.heldBy) &&
    Array.isArray(order.lines) && order.lines.length > 0 &&
    order.lines.every((line) => typeof line?.productId === 'string' && typeof line.name === 'string' && typeof line.quantity === 'string') &&
    typeof order.method === 'string' && typeof order.reference === 'string';
}

// An unreadable list is reported, never silently treated as empty, so the cashier knows held carts were lost.
export function readHeldOrders(branchId: string | null): HeldOrdersRead {
  if (!branchId) return { orders: [], unreadable: false };
  try {
    const raw = localStorage.getItem(heldOrdersStorageKey(branchId));
    if (raw === null) return { orders: [], unreadable: false };
    const value = JSON.parse(raw) as { version?: unknown; orders?: unknown };
    if (value.version !== VERSION || !Array.isArray(value.orders) || !value.orders.every(isHeldOrder)) {
      return { orders: [], unreadable: true };
    }
    return { orders: value.orders, unreadable: false };
  } catch {
    return { orders: [], unreadable: true };
  }
}

// Returns false when the browser refuses to store the list.
export function writeHeldOrders(branchId: string, orders: HeldOrder[]): boolean {
  try {
    if (orders.length === 0) localStorage.removeItem(heldOrdersStorageKey(branchId));
    else localStorage.setItem(heldOrdersStorageKey(branchId), JSON.stringify({ version: VERSION, orders }));
    return true;
  } catch {
    return false;
  }
}

export function newHeldOrderId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `held-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
