import type { PaymentMethod, PosSaleStatus, SalesChannel } from '@prisma/client';

export interface PosSaleLineResponse {
  productId: string | null;
  name: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  total: string;
}

export interface PosSaleSummaryResponse {
  id: string;
  branchId: string;
  // IN_BRANCH today; the online store and staff orders are approved channels for later phases.
  channel: SalesChannel;
  status: PosSaleStatus;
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
}

export interface PosSaleResponse extends PosSaleSummaryResponse {
  invoiceId: string;
  reference: string | null;
  subtotal: string;
  discount: { type: 'AMOUNT' | 'PERCENT'; value: string } | null;
  discountTotal: string;
  lines: PosSaleLineResponse[];
  cancellation: {
    at: string;
    by: { id: string; name: string | null };
    reason: string;
    creditNoteNo: string | null;
    refundReceiptNo: string | null;
  } | null;
}

export interface PosSalePageResponse {
  items: PosSaleSummaryResponse[];
  total: number;
  page: number;
  pageSize: number;
}

// The settled result of a sale attempt. SOLD carries the sale that the attempt made; NOT_SOLD is final:
// the attempt's key is recorded and can never make a sale.
export interface PosSaleAttemptResolution {
  outcome: 'SOLD' | 'NOT_SOLD';
  sale: PosSaleSummaryResponse | null;
}


export interface PosHeldOrderResponse {
  id: string;
  recoveryAvailable: boolean;
  branchId: string;
  heldAt: string;
  heldBy: { id: string; name: string | null };
  lines: { productId: string; name: string; quantity: string }[];
  // hidden: the caller lacks member.read in this branch, so id, memberNo and fullName are null.
  member: { id: string | null; memberNo: number | null; fullName: string | null; hidden: boolean } | null;
  discount: { type: 'AMOUNT' | 'PERCENT'; value: string } | null;
  method: PaymentMethod;
  reference: string;
}

export interface PosHeldOrderClaimResponse extends PosHeldOrderResponse {
  claimExpiresAt: string;
}

export interface PosHeldOrderListResponse {
  orders: PosHeldOrderResponse[];
}
