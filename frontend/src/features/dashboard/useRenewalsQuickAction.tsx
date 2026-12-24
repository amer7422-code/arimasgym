import { useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { APP_ICONS } from '../../shared/ui/AppIcon';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';

export type RenewalsQuickAction = {
  id: 'expiring';
  label: string;
  description: string;
  footer: ReactNode;
  icon: LucideIcon;
};

type Summary = { cardEnabled: boolean; withinDays: number; dueCount: number };

/**
 * SUB-RENEW-01: the "renewals due" card among the quick actions. It shows only while the owner has turned it on in
 * Settings > Subscription settings > 6. Renewals and returning customers, and only for staff who may follow up
 * expiring subscriptions (subscription.expiring.manage). It counts the subscriptions ending within the renewal list
 * days and not yet renewed, and opens that list.
 */
export function useRenewalsQuickAction(isArabic: boolean): RenewalsQuickAction[] {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const allowed = auth.hasPermission('subscription.expiring.manage');
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    setSummary(null);
    if (!allowed || !branchId) return undefined;
    let active = true;
    apiRequest<Summary>(`/subscriptions/renewals-summary?branchId=${encodeURIComponent(branchId)}`)
      .then((s) => { if (active && s?.cardEnabled) setSummary(s); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [allowed, branchId]);

  if (!summary) return [];
  return [{
    id: 'expiring',
    label: pick('التجديدات المستحقة', 'Renewals due'),
    description: pick(`اشتراكات تنتهي خلال ${summary.withinDays} يوماً ولم تُجدَّد`, `Subscriptions ending within ${summary.withinDays} days and not yet renewed`),
    footer: <>{pick('مستحقة', 'Due')}: <b className="tabular-nums text-slate-900">{summary.dueCount}</b> · {pick('خلال', 'within')} {summary.withinDays} {pick('يوماً', 'days')}</>,
    icon: APP_ICONS.expiring.icon,
  }];
}
