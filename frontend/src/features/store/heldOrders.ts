import type { DiscountType, PaymentMethod } from './posApi';

// Shared, branch-scoped parked carts. A held order is not a sale and has no financial or stock effects.
export type HeldLine = { productId: string; name: string; quantity: string };

// hidden: the cashier lacks member.read in this branch; the server sends no member id, number or name.
export type HeldMember = { id: string | null; memberNo: number | null; fullName: string | null; hidden: boolean };

export type HeldOrder = {
  id: string;
  recoveryAvailable?: boolean;
  branchId: string;
  heldAt: string;
  heldBy: { id: string; name: string | null };
  lines: HeldLine[];
  member: HeldMember | null;
  discount: { type: DiscountType; value: string } | null;
  method: PaymentMethod;
  reference: string;
};

export type HeldOrdersRead = { orders: HeldOrder[]; unreadable: boolean };

// Server-enforced per-branch safety limit; multiple devices share this same list.
export const MAX_HELD_ORDERS = 20;

export function newHeldOrderId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
        const value = Math.floor(Math.random() * 16);
        return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
      });
}


// A hold request that was sent but whose answer was not received (for example the connection dropped
// after the server saved it). It is written before sending and reused, with the same id and content,
// on the next attempt, so a retry never creates a second held order.
export type HoldRequest = {
  id: string;
  branchId: string;
  lines: { productId: string; quantity: string }[];
  memberId?: string;
  discount?: { type: DiscountType; value: string };
  method: PaymentMethod;
  reference: string;
};
export type PendingHold = { branchId: string; cashierId: string; request: HoldRequest };

export function pendingHoldStorageKey(branchId: string, cashierId: string): string {
  return `arimas.pos.pending-hold:${branchId}:${cashierId}`;
}

export function readPendingHold(branchId: string | null, cashierId: string | null): PendingHold | null {
  if (!branchId || !cashierId) return null;
  try {
    const raw = localStorage.getItem(pendingHoldStorageKey(branchId, cashierId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PendingHold>;
    const request = value.request;
    if (value.branchId !== branchId || value.cashierId !== cashierId || !request || typeof request.id !== 'string' ||
        request.branchId !== branchId || !Array.isArray(request.lines) || typeof request.method !== 'string') return null;
    return { branchId, cashierId, request };
  } catch {
    return null;
  }
}

export function writePendingHold(pending: PendingHold): boolean {
  try {
    localStorage.setItem(pendingHoldStorageKey(pending.branchId, pending.cashierId), JSON.stringify(pending));
    return true;
  } catch {
    return false;
  }
}

export function clearPendingHold(branchId: string, cashierId: string): void {
  try {
    localStorage.removeItem(pendingHoldStorageKey(branchId, cashierId));
  } catch {
    // A leftover entry is harmless: resending it returns the same saved order.
  }
}

// Same cart, ignoring the id: a retry of the pending request rather than a new hold.
export function sameHoldContent(a: Omit<HoldRequest, 'id'>, b: Omit<HoldRequest, 'id'>): boolean {
  const key = (r: Omit<HoldRequest, 'id'>) => JSON.stringify([
    r.branchId,
    [...r.lines].map((line): [string, string] => [line.productId, line.quantity]).sort((x, y) => x[0].localeCompare(y[0])),
    r.memberId ?? null,
    r.discount ? [r.discount.type, r.discount.value] : null,
    r.method,
    r.method === 'CASH' ? '' : r.reference,
  ]);
  return key(a) === key(b);
}

export type HeldOrderRecovery = { orderId: string; branchId: string; cashierId: string; claimToken: string };

export function heldOrderRecoveryStorageKey(branchId: string, cashierId: string): string {
  return `arimas.pos.held-order-recovery:${branchId}:${cashierId}`;
}

export function readHeldOrderRecovery(branchId: string | null, cashierId: string | null): HeldOrderRecovery | null {
  if (!branchId || !cashierId) return null;
  try {
    const raw = localStorage.getItem(heldOrderRecoveryStorageKey(branchId, cashierId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<HeldOrderRecovery>;
    if (value.branchId !== branchId || value.cashierId !== cashierId || typeof value.orderId !== 'string' || typeof value.claimToken !== 'string') return null;
    return { orderId: value.orderId, branchId, cashierId, claimToken: value.claimToken };
  } catch {
    return null;
  }
}

export function newHeldOrderClaimToken(): string | null {
  try {
    return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null;
  } catch {
    return null;
  }
}
