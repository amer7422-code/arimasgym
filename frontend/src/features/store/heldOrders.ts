import type { DiscountType, MemberOption, PaymentMethod } from './posApi';

// Shared, branch-scoped parked carts. A held order is not a sale and has no financial or stock effects.
export type HeldLine = { productId: string; name: string; quantity: string };

export type HeldOrder = {
  id: string;
  branchId: string;
  heldAt: string;
  heldBy: { id: string; name: string | null };
  lines: HeldLine[];
  member: MemberOption | null;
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
    : `held-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
