import type { DiscountType, MemberOption, PaymentMethod } from './posApi';

// Shared, branch-scoped parked carts. A held order is not a sale and has no financial or stock effects.
export type HeldLine = { productId: string; name: string; quantity: string };

export type HeldOrder = {
  id: string;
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
