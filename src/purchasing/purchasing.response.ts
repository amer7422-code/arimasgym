import type { ExpenseMethod, ExpenseStatus } from "../finance/expenses.dto";
import type { PurchaseStatus, TransferStatus } from "./purchasing.dto";

// INV-01. Amounts and quantities are decimal strings; days are YYYY-MM-DD.
export interface StaffName {
  id: string;
  name: string | null;
}

export interface SupplierBalance {
  currency: string;
  purchases: number;
  total: string;
  paid: string;
  /** Payments waiting for approval. */
  waiting: string;
  /** What is left after both. */
  owed: string;
}

export interface SupplierResponse {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  isActive: boolean;
}

export interface SupplierRow extends SupplierResponse {
  /** Per currency, over the branches the reader sees. */
  balances: SupplierBalance[];
}

export interface PurchaseMoney {
  total: string;
  paid: string;
  waiting: string;
  owed: string;
}

export interface PurchaseRow extends PurchaseMoney {
  id: string;
  purchaseNo: string;
  branchId: string;
  branchName: string;
  supplier: { id: string; name: string } | null;
  supplierInvoiceNo: string | null;
  purchasedOn: string;
  currency: string;
  status: PurchaseStatus;
  lineCount: number;
}

export interface PurchaseLineResponse {
  productId: string;
  productName: string;
  unit: { id: string; nameAr: string; nameEn: string };
  factor: string;
  quantity: string;
  /** The same quantity in the product's own unit. */
  baseQuantity: string;
  unitCost: string;
  lineTotal: string;
}

export interface PurchasePayment {
  id: string;
  expenseNo: string;
  amount: string;
  method: ExpenseMethod;
  reference: string | null;
  spentOn: string;
  status: ExpenseStatus;
}

export interface PurchaseResponse extends PurchaseRow {
  note: string | null;
  lines: PurchaseLineResponse[];
  payments: PurchasePayment[];
  recordedBy: StaffName;
  recordedAt: string;
  cancelledBy: StaffName | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** What this reader may do with it now. */
  actions: { pay: boolean; cancel: boolean };
}

export interface PurchasePageResponse {
  items: PurchaseRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Everything the branch still owes its suppliers, whatever the filters, per currency. */
  owed: { currency: string; amount: string; purchases: number }[];
}

export interface TransferBranch {
  id: string;
  name: string;
}

export interface TransferRow {
  id: string;
  transferNo: string;
  fromBranch: TransferBranch;
  toBranch: TransferBranch;
  status: TransferStatus;
  lineCount: number;
  sentBy: StaffName;
  sentAt: string;
  decidedBy: StaffName | null;
  decidedAt: string | null;
}

export interface TransferLineResponse {
  lineNo: number;
  productId: string;
  productName: string;
  unit: { id: string; nameAr: string; nameEn: string };
  quantity: string;
  toProductId: string | null;
  toProductName: string | null;
  /** For whoever receives it: the receiving branch's product with the same barcode, code or name; null when none. */
  suggestedProductId: string | null;
}

export interface TransferResponse extends TransferRow {
  note: string | null;
  decisionNote: string | null;
  lines: TransferLineResponse[];
  actions: { receive: boolean; cancel: boolean };
}

export interface TransferPageResponse {
  items: TransferRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Transfers on their way to this branch, whatever the filters. */
  incoming: number;
}
