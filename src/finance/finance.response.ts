import type { PaymentKind, PaymentMethod } from '@prisma/client';

export interface PaymentBaseResponse {
  id: string;
  kind: PaymentKind;
  receiptNo: string;
  // Null only for a walk-in point-of-sale payment or refund.
  memberId: string | null;
  member?: { fullName: string; memberNo: number };
  posSaleId: string | null;
  subscriptionId: string | null;
  branchId: string;
  branch?: { code: string; name: string };
  cashSessionId: string | null;
  refundOfId: string | null;
  amount: string;
  currency: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  receivedById: string | null;
  paidAt: Date;
}

export interface PaymentPageResponse {
  total: number;
  page: number;
  pageSize: number;
  items: PaymentBaseResponse[];
}

export interface PaymentAllocationItemResponse {
  id: string;
  invoiceId: string;
  amount: string;
}

export interface PaymentAllocationResult {
  allocations: PaymentAllocationItemResponse[];
  unallocatedAmount: string;
  currency: string;
}

export interface PaymentCollectionResponse extends PaymentBaseResponse, PaymentAllocationResult {
  memberBalance: string;
  memberBalanceCurrency: string;
}

export interface PaymentDetailResponse extends PaymentBaseResponse {
  unallocatedAmount: string;
  unallocatedCurrency: string;
  refunds: PaymentBaseResponse[];
  allocations: {
    id: string;
    invoiceId: string;
    invoiceNo: string;
    amount: string;
    currency: string;
  }[];
}

export interface PaymentRefundResponse extends PaymentBaseResponse {
  memberBalance: string;
  memberBalanceCurrency: string;
}

export interface PaymentAllocationReversalResponse {
  id: string;
  paymentId: string;
  invoiceId: string;
  amount: string;
  reversedAt: Date | null;
}

export interface CashSessionResponse {
  id: string;
  branchId: string;
  isOpen: boolean;
  openingFloat: string;
  openedById: string;
  openedAt: Date;
  expectedCash: string | null;
  countedCash: string | null;
  difference: string | null;
  closedById: string | null;
  closedAt: Date | null;
  closingNote: string | null;
}

export interface CashSessionPageResponse {
  total: number;
  page: number;
  pageSize: number;
  items: CashSessionResponse[];
}
