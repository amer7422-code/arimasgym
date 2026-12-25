export interface CurrencyCollectionSummary {
  net: string;
  byMethod: Record<string, string>;
}

export interface ReportSummaryBranch {
  branch: {
    id: string;
    code: string;
    name: string;
    currency: string;
  };
  /** Legacy scalar amount, explicitly denominated in the branch home currency. */
  revenueCurrency: string;
  revenue: string;
  /** Authoritative revenue totals grouped by journal-entry currency: subscriptions, shop and services. */
  revenueByCurrency: Record<string, string>;
  /** Legacy scalar amount, explicitly denominated in the branch home currency. */
  collectionsCurrency: string;
  collectionsNet: string;
  collectionsByMethod: Record<string, string>;
  /** Authoritative payment collections grouped by payment currency. */
  collectionsByCurrency: Record<string, CurrencyCollectionSummary>;
  checkInsAllowed: number;
  checkInsDenied: number;
  newMembers: number;
  newSubscriptions: number;
}

export interface ReportSummaryTotal {
  /** Present only when all included branches share one home currency. */
  currency: string;
  revenue: string;
  revenueByCurrency: Record<string, string>;
  collectionsNet: string;
  collectionsByCurrency: Record<string, CurrencyCollectionSummary>;
  checkInsAllowed: number;
  checkInsDenied: number;
  newMembers: number;
  newSubscriptions: number;
}

export interface ReportSummaryResponse {
  from: string;
  to: string;
  branches: ReportSummaryBranch[];
  /** Null when branch home currencies differ; currency buckets remain per branch. */
  total: ReportSummaryTotal | null;
}

export interface ExpiringSubscriptionReportRow {
  branch: string;
  member: { id: string; memberNo: number; fullName: string; phone: string | null };
  plan: string;
  endDate: string;
  remainingSessions: number | null;
}

export interface DebtorReportRow {
  member: { id: string; memberNo: number; fullName: string; phone: string | null; homeBranch: { code: string } } | null;
  currency: string;
  balance: string;
}

export interface TrialBalanceLine {
  account: string;
  debit: string;
  credit: string;
}

export interface TrialBalanceReportRow {
  branch: string;
  currency: string;
  lines: TrialBalanceLine[];
  totalDebit: string;
  totalCredit: string;
  balanced: boolean;
}


export interface MonthlyCurrencySummary {
  revenue: string;
  expenses: string;
  net: string;
  /** Omitted unless report.sales.own or report.sales.all is held in this branch. */
  sales?: string;
  /** Omitted unless subscription sales are visible in this branch. */
  salesCount?: number;
  /** SUB-TRANSFER-01: transfer fees, already inside sales; only when the settings add them to the sales total. */
  transferFees?: string;
  payments: string;
  refunds: string;
  collectionsNet: string;
}
export interface MonthlySalesSeller {
  sellerId: string | null;
  sellerName: string | null;
  currency: string;
  sales: string;
  salesCount: number;
  /** SUB-TRANSFER-01: transfer fees counted for this seller; only when the settings show them per seller. */
  transferFees?: string;
}
/** DASH-LOOK-01: money figures for one period in the branch currency. */
export interface GlanceAmounts {
  revenue: string;
  expenses: string;
  net: string;
}
/** DASH-LOOK-01: the dashboard's revenue card, read from posted ledger lines. */
export interface RevenueGlanceResponse {
  branchId: string;
  currency: string;
  today: GlanceAmounts & { date: string };
  month: GlanceAmounts & { from: string; to: string };
  /** The same days of last month. */
  previous: GlanceAmounts & { from: string; to: string };
  /** Percent change against the same days of last month; null when that amount was zero. */
  change: { revenue: number | null; expenses: number | null; net: number | null };
  /** One entry per day of this month up to today. */
  daily: Array<{ date: string; revenue: string }>;
  /** Currencies with entries this month that the card leaves out; amounts are never mixed. */
  otherCurrencies: string[];
}
/** DASH-LOOK-01: numbers on the dashboard cards. A group is null without the permission of the screen it opens. */
export interface DashboardCardsResponse {
  branchId: string;
  members: { active: number; inactive: number; newThisMonth: number; newLastMonth: number } | null;
  subscriptions: { active: number; soldThisMonth: number; soldLastMonth: number; endingSoon: number; endingSoonDays: number } | null;
  ended: { total: number; thisMonth: number } | null;
  frozen: { total: number } | null;
  plans: { active: number } | null;
  leads: { open: number; followUpsDue: number } | null;
  team: { staff: number; trainers: number } | null;
}
export interface MonthlyReportBranch {
  branch: { id: string; code: string; name: string; currency: string };
  byCurrency: Record<string, MonthlyCurrencySummary>;
  /** The effective, permission-checked view for this branch. */
  salesView?: 'own' | 'all';
  salesBySeller?: MonthlySalesSeller[];
}
export interface MonthlyReportResponse {
  month: string;
  branches: MonthlyReportBranch[];
  totalByCurrency: Record<string, MonthlyCurrencySummary>;
  /** Present only when both modes are granted across every returned branch. */
  salesViewOptions?: Array<'own' | 'all'>;
}

// SUB-REASONS-02: the reasons and fees report.
export type ReasonKind = 'DISCOUNT' | 'REFUND' | 'CANCEL' | 'FREEZE' | 'TRANSFER' | 'CHANGE' | 'POS_CANCEL' | 'SELLER_CHANGE' | 'RESCHEDULE';
export type FeeKind = 'TRANSFER' | 'CHANGE' | 'CANCEL';
export interface ReasonReportRow {
  kind: ReasonKind;
  /** The reason as staff wrote or picked it; null when none was kept. */
  reason: string | null;
  count: number;
  /** Null for steps that move no money (freeze, transfer, package change, seller change, reschedule). */
  currency: string | null;
  amount: string | null;
}
export interface FeeReportRow {
  kind: FeeKind;
  currency: string;
  count: number;
  amount: string;
}
export interface ReasonsReportBranch {
  branch: { id: string; code: string; name: string; currency: string };
  reasons: ReasonReportRow[];
  fees: FeeReportRow[];
}
export interface ReasonsReportResponse {
  from: string;
  to: string;
  branches: ReasonsReportBranch[];
  /** Every branch above added up; amounts stay apart per currency. */
  total: { reasons: ReasonReportRow[]; fees: FeeReportRow[] };
}

// REP-LISTS-01: the lists behind the reports. Dates are calendar days in the row's branch.
export interface ReportListMember {
  id: string;
  memberNo: number;
  fullName: string;
  phone: string | null;
}
export interface InstalmentListRow {
  /** The member's home branch. */
  branch: string;
  member: ReportListMember;
  subscriptionId: string;
  plan: string;
  seq: number;
  dueDate: string;
  /** Days past the due day; 0 while it is not overdue. */
  daysOverdue: number;
  remaining: string;
  currency: string;
}
export interface InstalmentListTotal {
  currency: string;
  overdue: string;
  overdueCount: number;
  /** Due today or within the days asked for. */
  upcoming: string;
  upcomingCount: number;
}
export interface InstalmentListResponse {
  days: number;
  rows: InstalmentListRow[];
  count: number;
  /** True when rows were left out of the list. */
  truncated: boolean;
  totals: InstalmentListTotal[];
}
export interface AbsentMemberRow {
  branch: string;
  member: ReportListMember;
  plan: string;
  endDate: string;
  /** The last allowed entry at any branch; null when the member never came. */
  lastVisit: string | null;
  /** Days since the last visit, or since the subscription started when that is later. */
  daysAway: number;
}
export interface AbsentMembersResponse {
  days: number;
  rows: AbsentMemberRow[];
  count: number;
  truncated: boolean;
}
export interface RefundListRow {
  id: string;
  receiptNo: string;
  refundOfReceiptNo: string | null;
  branch: string;
  date: string;
  member: ReportListMember | null;
  /** MEMBER: money from the member's own account, such as a cancelled subscription's credit. */
  source: 'MEMBER' | 'SHOP' | 'SERVICE';
  amount: string;
  currency: string;
  method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET';
  reason: string | null;
  staffName: string | null;
}
export interface RefundListResponse {
  from: string;
  to: string;
  rows: RefundListRow[];
  count: number;
  truncated: boolean;
  totals: Array<{ currency: string; amount: string; count: number }>;
}
export interface SalesPart {
  amount: string;
  count: number;
}
export interface SellerComparisonRow {
  /** Null for sales with no seller kept. */
  sellerId: string | null;
  sellerName: string | null;
  currency: string;
  subscriptions: SalesPart;
  shop: SalesPart;
  services: SalesPart;
  total: string;
}
export interface SellerComparisonResponse {
  from: string;
  to: string;
  /** Whose sales the rows cover; null without a sales permission. */
  view: 'own' | 'all' | null;
  /** True when both sales permissions are held in every branch asked for. */
  mayChooseView: boolean;
  rows: SellerComparisonRow[];
}
export interface SoldSubscriptionRow {
  id: string;
  branch: string;
  date: string;
  member: ReportListMember;
  plan: string;
  startDate: string;
  endDate: string;
  price: string;
  currency: string;
  status: 'ACTIVE' | 'FROZEN' | 'CANCELLED' | 'SUSPENDED';
  isRenewal: boolean;
  /** Null without report.sales.all, or when no seller was kept. */
  sellerName: string | null;
}
export interface SoldSubscriptionsResponse {
  from: string;
  to: string;
  rows: SoldSubscriptionRow[];
  count: number;
  renewals: number;
  truncated: boolean;
}
