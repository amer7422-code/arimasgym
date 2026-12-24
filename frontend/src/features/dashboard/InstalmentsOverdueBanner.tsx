import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { SolidAlert } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatCurrency, formatNumber } from '../../shared/formatters';

type Summary = {
  bannerEnabled: boolean;
  overdueCount: number;
  overdueMembers: number;
  overdueAmount: string;
  currency: string | null;
};

/**
 * SUB-INST-01: the overdue-instalments warning bar on the dashboard. It shows only while the owner has turned it on in
 * Settings > Subscription settings > 7. Instalments and debt, only for staff who may see members' finances
 * (member.finance.read), and only while the branch has overdue instalments.
 * DASH-LOOK-01: the coloured bar of the owner's picture. Its button opens the late instalments when the caller has a
 * place to open; without one the bar says where they are.
 */
export default function InstalmentsOverdueBanner({
  isArabic,
  locale,
  onReview,
}: {
  isArabic: boolean;
  locale: string;
  onReview?: () => void;
}) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const allowed = auth.hasPermission('member.finance.read');
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    setSummary(null);
    if (!allowed || !branchId) return undefined;
    let active = true;
    apiRequest<Summary>(
      `/subscriptions/instalments-summary?branchId=${encodeURIComponent(branchId)}`,
    )
      .then((s) => {
        if (active && s?.bannerEnabled && s.overdueCount > 0) setSummary(s);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [allowed, branchId]);

  if (!summary) return null;
  const amount = summary.currency
    ? formatCurrency(summary.overdueAmount, summary.currency, locale)
    : summary.overdueAmount;
  const count = formatNumber(summary.overdueCount, locale);
  const members = formatNumber(summary.overdueMembers, locale);
  return (
    <div
      className="dash-overdue"
      data-testid="instalments-overdue-banner"
      role="status"
    >
      <span aria-hidden="true" className="dash-overdue-icon">
        <SolidAlert className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-base font-black">
          {isArabic ? 'أقساط متأخرة' : 'Overdue instalments'}
        </strong>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold">
          <span className="dash-overdue-count tabular-nums">
            {isArabic ? `${count} متأخر` : `${count} overdue`}
          </span>
          <bdi className="tabular-nums">{amount}</bdi>
          <span className="font-semibold">
            {isArabic ? `على ${members} عضو` : `for ${members} members`}
          </span>
        </span>
        {!onReview && (
          <span className="mt-1 block text-xs font-semibold">
            {isArabic
              ? 'تظهر الأقساط في ملف كل عضو.'
              : "Each member's profile shows them."}
          </span>
        )}
      </span>
      {onReview && (
        <button
          className="dash-overdue-button"
          onClick={onReview}
          type="button"
        >
          {isArabic ? 'مراجعة الآن' : 'Review now'}
          <ArrowLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
        </button>
      )}
    </div>
  );
}
