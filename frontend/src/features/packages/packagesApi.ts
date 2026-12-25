import { apiRequest } from '../../api/client';
import type { VisitDaysPeriod } from '../../shared/visitDays';

// Packages are the existing subscription plans (`/plans`), shown under their new name «الباقات».
// Packages remain the existing subscription plans; PKG-02 extends their typed metadata.
export type PackageAccess = 'HOME_BRANCH' | 'SELECTED_BRANCHES' | 'ALL_BRANCHES';

export type Package = {
  id: string;
  branchId: string | null;
  typeId: string | null;
  typeName: string | null;
  archivedAt: string | null;
  showInApp: boolean;
  name: string;
  durationDays: number;
  sessions: number | null;
  trainerSessions?: number | null;
  trainerSessionDeductionMode?: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
  attendanceDays?: number[];
  attendanceDaysEnabled?: boolean;
  attendanceDaysEnforced?: boolean;
  attendanceTimesEnabled?: boolean;
  attendanceTimesEnforced?: boolean;
  accessWindows?: { weekday: number; openMinute: number; closeMinute: number }[];
  // PKG-DAYS-01: attendance days allowed per week, per month or over the subscription; both null = no limit.
  visitDaysLimit?: number | null;
  visitDaysPeriod?: VisitDaysPeriod | null;
  price: string;
  currency: string;
  access: PackageAccess;
  allowedBranchIds: string[];
  maxFreezeDays: number;
  // Highest discount, as a percent, a seller without the unlimited-discount right may give. Null: no cap.
  maxDiscountPercent?: string | null;
  // SUB-RENEW-01: the price for a returning customer; null = none.
  returningPrice?: string | null;
  // SUB-INST-01: this package's own minimum first payment for an instalment sale; null = the settings' minimum.
  instalmentMinFirstType?: 'FIXED' | 'PERCENT' | null;
  instalmentMinFirstValue?: string | null;
  // MEM-ADD-004: a guardian's name and phone are needed to sell this package.
  guardianRequired?: boolean;
  // SUB-START-01: INHERIT follows Subscription settings > Start and first attendance, ON or OFF overrides it.
  firstVisitPolicy?: FirstVisitPolicy;
  // REF-001: friends a member of this package may invite during one subscription.
  guestPasses?: number;
  // SUB-POINTS-01: points a paid sale of the package earns.
  points?: number;
  // SRV-01: free services the package includes, copied into each new subscription.
  includedServices?: { serviceId: string; name: string; quantity: number }[];
  // SUB-CHANGE-01: this package's own days for an upgrade or a downgrade after payment; null = the settings' days.
  changeUpgradeDays?: number | null;
  changeDowngradeDays?: number | null;
  isActive: boolean;
  branchPrices: { branchId: string; price: string; currency: string }[];
  priceAtBranch: { branchId: string; price: string; currency: string } | null;
};

export type PackageInput = {
  name: string;
  durationDays: number;
  sessions?: number | null;
  trainerSessions?: number | null;
  trainerSessionDeductionMode?: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY';
  attendanceDays?: number[];
  attendanceDaysEnabled?: boolean;
  attendanceDaysEnforced?: boolean;
  attendanceTimesEnabled?: boolean;
  attendanceTimesEnforced?: boolean;
  accessWindows?: { weekday: number; openMinute: number; closeMinute: number }[];
  visitDaysLimit?: number;
  visitDaysPeriod?: VisitDaysPeriod;
  price: string;
  currency: string;
  access: PackageAccess;
  // SUB-FREEZE-01: left out, the package starts with the freeze days of the subscription settings.
  maxFreezeDays?: number;
  branchId?: string;
  allowedBranchIds?: string[];
  typeId?: string;
  showInApp?: boolean;
  maxDiscountPercent?: string;
  guardianRequired?: boolean;
  firstVisitPolicy?: FirstVisitPolicy;
  guestPasses?: number;
  points?: number;
  returningPrice?: string;
  instalmentMinFirstType?: 'FIXED' | 'PERCENT';
  instalmentMinFirstValue?: string;
};

export type FirstVisitPolicy = 'INHERIT' | 'ON' | 'OFF';

export type PackageUpdate = { visitDaysLimit?: number | null; visitDaysPeriod?: VisitDaysPeriod | null; points?: number; name?: string; price?: string; maxFreezeDays?: number; isActive?: boolean; typeId?: string | null; showInApp?: boolean; maxDiscountPercent?: string | null; returningPrice?: string | null; instalmentMinFirstType?: 'FIXED' | 'PERCENT' | null; instalmentMinFirstValue?: string | null; guardianRequired?: boolean; firstVisitPolicy?: FirstVisitPolicy; guestPasses?: number; trainerSessions?: number | null; trainerSessionDeductionMode?: 'ON_EACH_CHECK_IN' | 'ON_TRAINING_COMPLETION' | 'ONCE_PER_DAY'; attendanceDays?: number[]; attendanceDaysEnabled?: boolean; attendanceDaysEnforced?: boolean; attendanceTimesEnabled?: boolean; attendanceTimesEnforced?: boolean; accessWindows?: { weekday: number; openMinute: number; closeMinute: number }[] };
export type PackageType = { id: string; name: string; sortOrder: number; isActive: boolean; createdAt: string; updatedAt: string };

const q = encodeURIComponent;

export const packagesApi = {
  list: (branchId: string) => apiRequest<Package[]>(`/plans?branchId=${q(branchId)}&includeInactive=true`),
  create: (body: PackageInput) => apiRequest<Package>('/plans', { method: 'POST', body }),
  update: (id: string, body: PackageUpdate) => apiRequest<Package>(`/plans/${q(id)}`, { method: 'PATCH', body }),
  archive: (id: string) => apiRequest<Package>(`/plans/${q(id)}/archive`, { method: 'POST' }),
  unarchive: (id: string) => apiRequest<Package>(`/plans/${q(id)}/unarchive`, { method: 'POST' }),
  types: () => apiRequest<PackageType[]>('/plan-types'),
  // PKG-DAYS-01: whether packages may limit attendance days (Subscription settings, 9. Package policy). Staff who may
  // not read the settings see the field.
  visitDaysEnabled: () => apiRequest<{ visitDaysEnabled?: boolean }>('/subscription-settings').then((s) => s.visitDaysEnabled !== false).catch(() => true),
  // SUB-CHANGE-01: every package the staff member sees, and a package's own days for a change after payment.
  all: () => apiRequest<Package[]>('/plans?includeInactive=true'),
  setChangeDays: (body: { planIds: string[]; upgradeDays: number | null; downgradeDays: number | null }) =>
    apiRequest<{ updated: number }>('/subscription-settings/plan-change-days', { method: 'PUT', body }),
  createType: (body: { name: string; sortOrder?: number }) => apiRequest<PackageType>('/plan-types', { method: 'POST', body }),
  updateType: (id: string, body: { name?: string; sortOrder?: number; isActive?: boolean }) => apiRequest<PackageType>(`/plan-types/${q(id)}`, { method: 'PATCH', body }),
  stats: (branchId: string, options: { period?: string; dataScope?: string; periodFrom?: string; periodTo?: string } = {}) => {
    const params = new URLSearchParams({ branchId, period: options.period ?? 'all', dataScope: options.dataScope ?? 'currentBranch' });
    if (options.periodFrom) params.set('periodFrom', options.periodFrom);
    if (options.periodTo) params.set('periodTo', options.periodTo);
    return apiRequest<{ branchId: string; branchIds: string[]; period: string; dataScope: string; totalPlans: number; activePlanCount: number; inactivePlanCount: number; archivedCount: number; inAppCount: number; items: { planId: string; name: string; typeName: string | null; sold: number; active: number; activeMembers: number; remainingSessions: number | null; seatsLeft: number | null; seatsLeftAvailable: boolean }[] }>(`/plans/stats?${params.toString()}`);
  },
  setBranchPrice: (id: string, branchId: string, price: string) =>
    apiRequest<Package>(`/plans/${q(id)}/branch-prices/${q(branchId)}`, { method: 'PUT', body: { price } }),
  // 204 No Content: the caller updates its own list.
  removeBranchPrice: (id: string, branchId: string) =>
    apiRequest<void>(`/plans/${q(id)}/branch-prices/${q(branchId)}`, { method: 'DELETE' }),
};

export const DURATION_CHIPS = [30, 90, 180, 365] as const;

// Money is summed in whole cents (BigInt), never in floating point.
export function toCents(value: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return BigInt(match[1] ?? '0') * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
}

export function formatCents(cents: bigint): string {
  const sign = cents < 0n ? '-' : '';
  const abs = cents < 0n ? -cents : cents;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

// Average sale price at the branch, rounded half up to the cent, over packages priced in the branch currency.
export function averagePrice(packages: Package[], currency: string): string | null {
  const prices = packages
    .filter((item) => item.priceAtBranch?.currency === currency)
    .map((item) => toCents(item.priceAtBranch?.price ?? ''))
    .filter((cents): cents is bigint => cents !== null);
  if (prices.length === 0) return null;
  const total = prices.reduce((sum, cents) => sum + cents, 0n);
  const count = BigInt(prices.length);
  return formatCents((total * 2n + count) / (count * 2n));
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

// A printable price list of the active packages at the branch, opened in a new window for printing.
export function priceListHtml(input: { title: string; branchName: string; isArabic: boolean; rows: { name: string; days: string; sessions: string; price: string }[]; headers: [string, string, string, string]; printedAt: string }): string {
  const dir = input.isArabic ? 'rtl' : 'ltr';
  const rows = input.rows.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.days)}</td><td>${escapeHtml(row.sessions)}</td><td class="price">${escapeHtml(row.price)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="${input.isArabic ? 'ar' : 'en'}" dir="${dir}"><head><meta charset="utf-8"><title>${escapeHtml(input.title)}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#0f172a}h1{margin:0 0 4px;font-size:24px}p{margin:0 0 20px;color:#475569}
table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e2e8f0;padding:10px 8px;text-align:start}th{background:#f1f5f9}
.price{font-weight:800;direction:ltr;unicode-bidi:isolate}</style></head><body>
<h1>${escapeHtml(input.title)}</h1><p>${escapeHtml(input.branchName)} · ${escapeHtml(input.printedAt)}</p>
<table><thead><tr>${input.headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
}
