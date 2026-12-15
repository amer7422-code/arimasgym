import { apiRequest } from '../../api/client';
import type { HeldOrder } from './heldOrders';

export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';
export type SaleStatus = 'COMPLETED' | 'CANCELLED';
export type DiscountType = 'AMOUNT' | 'PERCENT';

export type SaleSummary = {
  id: string;
  branchId: string;
  // IN_BRANCH today; online store and staff orders come later.
  channel: 'IN_BRANCH';
  status: SaleStatus;
  invoiceNo: string;
  receiptNo: string;
  method: PaymentMethod;
  // Null for a walk-in customer.
  member: { id: string; memberNo: number; fullName: string } | null;
  cashier: { id: string; name: string | null };
  itemCount: number;
  total: string;
  currency: string;
  createdAt: string;
};

export type SaleDetail = SaleSummary & {
  invoiceId: string;
  reference: string | null;
  subtotal: string;
  discount: { type: DiscountType; value: string } | null;
  discountTotal: string;
  lines: { productId: string | null; name: string; quantity: string; unitPrice: string; discount: string; total: string }[];
  cancellation: { at: string; by: { id: string; name: string | null }; reason: string; creditNoteNo: string | null; refundReceiptNo: string | null } | null;
};

export type SalePage = { items: SaleSummary[]; total: number; page: number; pageSize: number };

// The server's final answer for a sale attempt: SOLD with the sale it made, or NOT_SOLD (the key can never sell).
export type SaleAttemptResolution = { outcome: 'SOLD'; sale: SaleSummary } | { outcome: 'NOT_SOLD'; sale: null };

export type SaleInput = {
  branchId: string;
  memberId?: string;
  // Keep the member of the recovered held order when the cashier was not sent its id.
  keepHeldMember?: boolean;
  items: { productId: string; quantity: string }[];
  discount?: { type: DiscountType; value: string };
  method: PaymentMethod;
  reference?: string;
  heldOrderId?: string;
  heldOrderClaimToken?: string;
};

export type MemberOption = { id: string; memberNo: number; fullName: string; phone: string };

const q = encodeURIComponent;

export const posApi = {
  resolveAttempt: (idempotencyKey: string, branchId: string) =>
    apiRequest<SaleAttemptResolution>(`/pos/sales/attempts/${q(idempotencyKey)}/resolve`, { method: 'POST', body: { branchId } }),
  sell: (body: SaleInput, idempotencyKey: string) =>
    apiRequest<SaleDetail>('/pos/sales', { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
  sales: (branchId: string, options: { status?: SaleStatus; q?: string; from?: string; to?: string; page?: number }) => {
    const params = new URLSearchParams({ branchId, page: String(options.page ?? 1), pageSize: '25' });
    if (options.status) params.set('status', options.status);
    if (options.q) params.set('q', options.q);
    if (options.from) params.set('from', options.from);
    if (options.to) params.set('to', options.to);
    return apiRequest<SalePage>(`/pos/sales?${params.toString()}`);
  },
  sale: (id: string) => apiRequest<SaleDetail>(`/pos/sales/${q(id)}`),
  heldOrders: (branchId: string) =>
    apiRequest<{ orders: HeldOrder[] }>(`/pos/held-orders?${new URLSearchParams({ branchId }).toString()}`),
  holdOrder: (body: { id: string; branchId: string; lines: { productId: string; quantity: string }[]; memberId?: string; discount?: { type: DiscountType; value: string }; method: PaymentMethod; reference?: string }) =>
    apiRequest<HeldOrder>('/pos/held-orders', { method: 'POST', body }),
  claimHeldOrder: (id: string, branchId: string, claimToken: string) =>
    apiRequest<HeldOrder & { claimExpiresAt: string }>(`/pos/held-orders/${q(id)}/claim`, { method: 'POST', body: { branchId, claimToken } }),
  confirmHeldOrder: (id: string, branchId: string, claimToken: string) =>
    apiRequest<{ confirmed: true }>(`/pos/held-orders/${q(id)}/confirm`, { method: 'POST', body: { branchId, claimToken } }),
  deleteHeldOrder: (id: string, branchId: string, claimToken?: string) => {
    const params = new URLSearchParams({ branchId });
    if (claimToken) params.set('claimToken', claimToken);
    return apiRequest<{ deleted: true }>(`/pos/held-orders/${q(id)}?${params.toString()}`, { method: 'DELETE' });
  },
  // The server refuses a cancellation unless the cashier confirms the money was actually handed back.
  cancel: (id: string, body: { reason: string; refundConfirmed: true; refundReference?: string }, idempotencyKey: string) =>
    apiRequest<SaleDetail>(`/pos/sales/${q(id)}/cancel`, { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
  members: (branchId: string, query: string) =>
    apiRequest<{ items: MemberOption[] }>(`/members?${new URLSearchParams({ branchId, q: query, page: '1', pageSize: '8' }).toString()}`),
};

export function methodLabel(method: PaymentMethod, isArabic: boolean): string {
  const ar: Record<PaymentMethod, string> = { CASH: 'نقدي', CARD: 'بطاقة', BANK_TRANSFER: 'تحويل بنكي', MOBILE_WALLET: 'محفظة' };
  const en: Record<PaymentMethod, string> = { CASH: 'Cash', CARD: 'Card', BANK_TRANSFER: 'Bank transfer', MOBILE_WALLET: 'Wallet' };
  return (isArabic ? ar : en)[method];
}

export function newIdempotencyKey(): string {
  return `pos-${crypto.randomUUID()}`;
}

// The same price rules as the server (which stays authoritative): lines rounded half up to the cent, the
// discount taken from the subtotal. Integer cents in BigInt, so the preview never drifts from the receipt.
const QUANTITY = /^\d{1,10}(\.\d{1,3})?$/;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

function scaled(value: string, decimals: number): bigint {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(decimals, '0').slice(0, decimals));
}

function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function lineCents(quantity: string, unitPrice: string): bigint | null {
  if (!QUANTITY.test(quantity) || !MONEY.test(unitPrice)) return null;
  return divideHalfUp(scaled(quantity, 3) * scaled(unitPrice, 2), 1000n);
}

export function discountCentsFor(subtotal: bigint, discount: { type: DiscountType; value: string } | null): bigint | null {
  if (!discount || !discount.value) return 0n;
  if (!MONEY.test(discount.value)) return null;
  const cents = discount.type === 'AMOUNT' ? scaled(discount.value, 2) : divideHalfUp(subtotal * scaled(discount.value, 2), 10000n);
  if (cents <= 0n) return null;
  if (discount.type === 'PERCENT' && scaled(discount.value, 2) >= 10000n) return null;
  return cents < subtotal ? cents : null;
}

export function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${fraction}`;
}
