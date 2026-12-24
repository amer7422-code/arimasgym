import { useEffect, useState } from 'react';
import { SolidAlert } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatCurrency, formatNumber } from '../../shared/formatters';

type Summary = { bannerEnabled: boolean; overdueCount: number; overdueMembers: number; overdueAmount: string; currency: string | null };

/**
 * SUB-INST-01: the overdue-instalments warning bar above the dashboard search. It shows only while the owner has turned
 * it on in Settings > Subscription settings > 7. Instalments and debt, only for staff who may see members' finances
 * (member.finance.read), and only while the branch has overdue instalments.
 */
export default function InstalmentsOverdueBanner({ isArabic, locale }: { isArabic: boolean; locale: string }) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const allowed = auth.hasPermission('member.finance.read');
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    setSummary(null);
    if (!allowed || !branchId) return undefined;
    let active = true;
    apiRequest<Summary>(`/subscriptions/instalments-summary?branchId=${encodeURIComponent(branchId)}`)
      .then((s) => { if (active && s?.bannerEnabled && s.overdueCount > 0) setSummary(s); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [allowed, branchId]);

  if (!summary) return null;
  const amount = summary.currency ? formatCurrency(summary.overdueAmount, summary.currency, locale) : summary.overdueAmount;
  return (
    <p className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800" data-testid="instalments-overdue-banner" role="status">
      <SolidAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
      {isArabic
        ? `${formatNumber(summary.overdueCount, locale)} قسط متأخر على ${formatNumber(summary.overdueMembers, locale)} عضو، بمبلغ ${amount}. تظهر الأقساط في ملف كل عضو.`
        : `${formatNumber(summary.overdueCount, locale)} overdue instalments for ${formatNumber(summary.overdueMembers, locale)} members, ${amount} in all. Each member's profile shows them.`}
    </p>
  );
}
