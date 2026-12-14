import type { DiscountType, MemberOption, PaymentMethod } from './posApi';

// Shared, branch-scoped parked carts. A held order is not a sale and has no financial or stock effects.
export type HeldLine = { productId: string; name: string; quantity: string };

export type HeldOrder = {
  id: string;
  recoveryAvailable?: boolean;
  branchId: string;
  heldAt: string;
  heldBy: { id: string; name: string | null };
  lines: HeldLine[];
  member: Pick<MemberOption, 'id' | 'memberNo' | 'fullName'> | null;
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
