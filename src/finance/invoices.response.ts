import type { InvoiceLineKind, InvoiceSource, InvoiceStatus, PaymentMethod } from '@prisma/client';

export interface InvoiceSummaryResponse {
  id: string;
  invoiceNo: string;
  branchId: string;
  branch: { id: string; code: string; name: string };
  // Null only for a walk-in point-of-sale invoice.
  memberId: string | null;
  member: { id: string; memberNo: number; fullName: string; phone: string | null } | null;
  posSaleId: string | null;
  source: InvoiceSource;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  allocated: string;
  credited: string;
  outstanding: string;
  isSettled: boolean;
}

export interface InvoicePageResponse {
  total: number;
  page: number;
  pageSize: number;
  items: InvoiceSummaryResponse[];
}

export interface InvoiceLineResponse {
  id: string;
  lineNo: number;
  kind: InvoiceLineKind;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  netAmount: string;
  taxCode: string | null;
  taxRate: string;
  taxAmount: string;
  lineTotal: string;
  revenueAccount: string;
  subscriptionId: string | null;
}

export interface InvoiceCreditNoteLineResponse {
  invoiceLineId: string;
  amount: string;
}

export interface InvoiceCreditNoteResponse {
  id: string;
  creditNoteNo: string;
  reason: string;
  total: string;
  createdAt: Date;
  lines: InvoiceCreditNoteLineResponse[];
}

export interface InvoicePaymentAllocationResponse {
  id: string;
  paymentId: string;
  receiptNo: string;
  amount: string;
  method: PaymentMethod;
  paidAt: Date;
}

export interface InvoiceDetailResponse extends InvoiceSummaryResponse {
  lines: InvoiceLineResponse[];
  creditNotes: InvoiceCreditNoteResponse[];
  allocations: InvoicePaymentAllocationResponse[];
}
