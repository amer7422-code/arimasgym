import type { PaymentMethod } from "@prisma/client";
import type { AssetSource, AssetState, DisposalKind } from "./assets.dto";

// FIN-PAGES-01. Amounts are decimal strings, days YYYY-MM-DD and months YYYY-MM in the branch's time zone. Two currencies are
// never added together.

export interface AssetPerson {
  id: string;
  name: string | null;
}

export interface FinanceSettingsResponse {
  branchId: string;
  currency: string;
  assetMinCost: string;
  budgetWarnPercent: number;
}

export interface AssetCategoryResponse {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** Null until the club writes how long such a thing is used. */
  lifeMonths: number | null;
  isActive: boolean;
}

/** What the forms need in one read. */
export interface AssetOptionsResponse {
  branchId: string;
  currency: string;
  today: string;
  drawerOpen: boolean;
  assetMinCost: string;
  referenceRequired: boolean;
  categories: AssetCategoryResponse[];
  suppliers: Array<{ id: string; name: string }>;
  can: {
    add: boolean;
    fromExpense: boolean;
    dispose: boolean;
    depreciate: boolean;
    manageSettings: boolean;
  };
}

/** An approved expense, with what is left of it to make an asset of. */
export interface AssetExpenseResponse {
  id: string;
  expenseNo: string;
  spentOn: string;
  category: string;
  payee: string | null;
  note: string | null;
  currency: string;
  amount: string;
  left: string;
}

export interface AssetDisposalResponse {
  kind: DisposalKind;
  disposedOn: string;
  amount: string;
  method: PaymentMethod | null;
  payer: string | null;
  reference: string | null;
  reason: string;
  /** Above zero a profit, below zero a loss. */
  gain: string;
  recordedBy: AssetPerson;
  entryId: string;
}

export interface AssetResponse {
  id: string;
  assetNo: string;
  name: string;
  branchId: string;
  branchName: string;
  category: { id: string; nameAr: string; nameEn: string | null };
  quantity: number;
  serialNo: string | null;
  location: string | null;
  supplier: { id: string; name: string } | null;
  source: AssetSource;
  expense: { id: string; expenseNo: string } | null;
  currency: string;
  cost: string;
  residual: string;
  accumulated: string;
  bookValue: string;
  acquiredOn: string;
  inUseFrom: string;
  depreciatesFrom: string;
  lifeMonths: number | null;
  /** What it loses in the next month to post. */
  monthly: string;
  note: string | null;
  state: AssetState;
  /** The day its next maintenance is due. */
  maintenanceDue: string | null;
  disposal: AssetDisposalResponse | null;
  removalReason: string | null;
  entryId: string | null;
  createdBy: AssetPerson;
  createdAt: string;
  actions: {
    edit: boolean;
    maintain: boolean;
    remove: boolean;
    dispose: boolean;
    undoDisposal: boolean;
  };
}

export interface AssetTotals {
  currency: string;
  count: number;
  cost: string;
  accumulated: string;
  bookValue: string;
}

export interface AssetPageResponse {
  items: AssetResponse[];
  total: number;
  page: number;
  pageSize: number;
  /** What the branches in view own now, whatever the filters. */
  totals: AssetTotals[];
  /** Assets nobody has written the years of use of. */
  withoutLife: number;
}

export interface AssetMaintenanceResponse {
  id: string;
  startsOn: string;
  endedOn: string | null;
  nextOn: string | null;
  note: string;
  expense: { id: string; expenseNo: string; amount: string | null } | null;
  createdBy: AssetPerson;
}

export interface AssetDetailResponse extends AssetResponse {
  maintenance: AssetMaintenanceResponse[];
  /** The newest month first. */
  depreciation: Array<{ month: string; amount: string }>;
}

export interface DepreciationLineResponse {
  assetId: string;
  assetNo: string;
  name: string;
  amount: string;
  /** Lost once this month is counted, and what is then left. */
  accumulated: string;
  bookValue: string;
}

export interface DepreciationRunResponse {
  id: string;
  month: string;
  currency: string;
  total: string;
  assets: number;
  status: "POSTED" | "REVERSED";
  entryId: string;
  postedBy: AssetPerson;
  postedAt: string;
  reversalReason: string | null;
  actions: { reverse: boolean };
}

export interface DepreciationResponse {
  branchId: string;
  branchName: string;
  currency: string;
  /** The month to read and post; null when nothing has ended that loses value. */
  next: {
    month: string;
    total: string;
    lines: DepreciationLineResponse[];
    /** The month is closed, so its entry counts today. */
    monthClosed: boolean;
    /** Months that have ended and wait, this one among them. */
    waiting: number;
  } | null;
  withoutLife: Array<{ id: string; assetNo: string; name: string }>;
  runs: DepreciationRunResponse[];
  can: { post: boolean };
}
