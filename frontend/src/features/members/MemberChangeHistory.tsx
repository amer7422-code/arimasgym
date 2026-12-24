import { formatCurrency, formatDate } from '../../shared/formatters';
import { ForwardArrow } from '../../shared/ui/DirectionIcons';
import { ArrowDown, ArrowUp } from 'lucide-react';

// SUB-CHANGE-01: the member's package changes (upgrades and downgrades), newest first. The server sends the list only
// while "Keep change history" is on in Subscription settings → 4, and the amounts only to staff with member.finance.read.

export type MemberChangeEntry = {
  id: string;
  direction: 'UPGRADE' | 'DOWNGRADE';
  fromPlanName: string;
  toPlanName: string;
  credit: string | null;
  fee: string | null;
  newPrice: string | null;
  currency: string;
  reason: string | null;
  createdById: string | null;
  createdAt: string;
};

type Props = { entries: MemberChangeEntry[]; isArabic: boolean };

export default function MemberChangeHistory({ entries, isArabic }: Props) {
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  if (entries.length === 0) return null;
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 p-3" data-testid="member-change-history">
      <h3 className="text-sm font-black">{isArabic ? 'سجل تغيير الباقات' : 'Package change history'}</h3>
      <ul className="divide-y divide-slate-100">
        {entries.map((entry) => (
          <li className="py-2 text-xs" key={entry.id}>
            <p className="flex flex-wrap items-center gap-1.5 font-bold">
              {entry.direction === 'UPGRADE' ? <ArrowUp aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-emerald-700" /> : <ArrowDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
              <span>{entry.direction === 'UPGRADE' ? (isArabic ? 'ترقية' : 'Upgrade') : (isArabic ? 'تخفيض' : 'Downgrade')}:</span>
              <span>{entry.fromPlanName}</span><ForwardArrow className="h-3.5 w-3.5 shrink-0" /><span>{entry.toPlanName}</span>
            </p>
            <p className="mt-1 text-slate-500">
              {formatDate(entry.createdAt, locale, { dateStyle: 'short' })}
              {entry.newPrice !== null && <> · {isArabic ? 'السعر الجديد' : 'New price'} <span className="tabular-nums">{formatCurrency(entry.newPrice, entry.currency, locale)}</span></>}
              {entry.credit !== null && Number(entry.credit) > 0 && <> · {isArabic ? 'رصيد محتسب' : 'Credit'} <span className="tabular-nums">{formatCurrency(entry.credit, entry.currency, locale)}</span></>}
              {entry.fee !== null && Number(entry.fee) > 0 && <> · {isArabic ? 'رسوم' : 'Fee'} <span className="tabular-nums">{formatCurrency(entry.fee, entry.currency, locale)}</span></>}
            </p>
            {entry.reason && <p className="mt-1 text-slate-600">{entry.reason}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
