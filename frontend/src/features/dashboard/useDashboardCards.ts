import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../api/client';
import { formatNumber } from '../../shared/formatters';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import type { CardChip } from './DashboardActionCard';
import type { QuickActionId } from './dashboardPreferences';

export type DashboardCards = {
  branchId: string;
  members: {
    active: number;
    inactive: number;
    newThisMonth: number;
    newLastMonth: number;
  } | null;
  subscriptions: {
    active: number;
    soldThisMonth: number;
    soldLastMonth: number;
    endingSoon: number;
    endingSoonDays: number;
  } | null;
  ended: { total: number; thisMonth: number } | null;
  frozen: { total: number } | null;
  plans: { active: number } | null;
  leads: { open: number; followUpsDue: number } | null;
  team: { staff: number; trainers: number } | null;
};

export type CardFigures = {
  value: string;
  description: string;
  chips: CardChip[];
};

/**
 * DASH-LOOK-01: the numbers on the dashboard cards, from GET /dashboard-cards. The server leaves out every group the
 * account has no permission for, and the cards then look as they did before. A failed request does the same.
 */
export function useDashboardCards(
  branchId: string | null,
  enabled: boolean,
  paused: boolean,
): DashboardCards | null {
  const [cards, setCards] = useState<DashboardCards | null>(null);
  const version = useRef(0);
  const active = enabled && Boolean(branchId);

  const load = useCallback(async () => {
    if (!active || !branchId) return;
    const request = version.current;
    const result = await apiRequest<DashboardCards>(
      `/dashboard-cards?branchId=${encodeURIComponent(branchId)}`,
    );
    if (request === version.current) setCards(result);
  }, [active, branchId]);

  useEffect(() => {
    setCards(null);
    load().catch(() => undefined);
    return () => {
      version.current += 1;
    };
  }, [load]);
  useAutoRefresh(load, { enabled: active && !paused });

  return cards;
}

/** The change against the same days of last month, in whole percent; no chip when last month had nothing. */
export function changeChip(
  current: number,
  previous: number,
  isArabic: boolean,
  locale: string,
): CardChip[] {
  if (previous <= 0) return [];
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return [];
  const amount = `${formatNumber(Math.abs(percent), locale)}%`;
  if (isArabic)
    return [
      {
        label: `${percent > 0 ? "أعلى" : "أقل"} ${amount} من الشهر الماضي`,
        tone: percent > 0 ? 'good' : 'bad',
      },
    ];
  return [
    {
      label: `${amount} ${percent > 0 ? "above" : "below"} last month`,
      tone: percent > 0 ? 'good' : 'bad',
    },
  ];
}

/** The number, caption and chips of each card the server sent figures for. */
export function cardFigures(
  cards: DashboardCards | null,
  isArabic: boolean,
  locale: string,
): Partial<Record<QuickActionId, CardFigures>> {
  if (!cards) return {};
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const n = (value: number) => formatNumber(value, locale);
  const some = (count: number, chip: CardChip): CardChip[] =>
    count > 0 ? [chip] : [];
  const figures: Partial<Record<QuickActionId, CardFigures>> = {};
  const { members, subscriptions, ended, frozen, plans, leads, team } = cards;

  if (members)
    figures.members = {
      value: n(members.active),
      description: pick('أعضاء ملفهم نشط', 'Members with an active file'),
      chips: [
        ...some(members.inactive, {
          label: pick(
            `غير نشط ${n(members.inactive)}`,
            `${n(members.inactive)} not active`,
          ),
          tone: 'plain',
        }),
        ...some(members.newThisMonth, {
          label: pick(
            `${n(members.newThisMonth)} جديد هذا الشهر`,
            `${n(members.newThisMonth)} new this month`,
          ),
          tone: 'info',
        }),
        ...changeChip(
          members.newThisMonth,
          members.newLastMonth,
          isArabic,
          locale,
        ),
      ],
    };
  if (subscriptions)
    figures.subscriptions = {
      value: n(subscriptions.active),
      description: pick('اشتراكات سارية اليوم', 'Subscriptions running today'),
      chips: [
        ...some(subscriptions.soldThisMonth, {
          label: pick(
            `${n(subscriptions.soldThisMonth)} بيعت هذا الشهر`,
            `${n(subscriptions.soldThisMonth)} sold this month`,
          ),
          tone: 'info',
        }),
        ...changeChip(
          subscriptions.soldThisMonth,
          subscriptions.soldLastMonth,
          isArabic,
          locale,
        ),
        ...some(subscriptions.endingSoon, {
          label: pick(
            `${n(subscriptions.endingSoon)} تنتهي خلال ${n(subscriptions.endingSoonDays)} يوماً`,
            `${n(subscriptions.endingSoon)} end within ${n(subscriptions.endingSoonDays)} days`,
          ),
          tone: 'warn',
        }),
      ],
    };
  if (ended)
    figures.endedSubscriptions = {
      value: n(ended.total),
      description: pick('كل ما انتهت مدته', 'All past their end date'),
      chips: some(ended.thisMonth, {
        label: pick(
          `${n(ended.thisMonth)} انتهت هذا الشهر`,
          `${n(ended.thisMonth)} ended this month`,
        ),
        tone: 'bad',
      }),
    };
  if (frozen)
    figures.frozenSubscriptions = {
      value: n(frozen.total),
      description: pick('مجمّدة الآن', 'Frozen now'),
      chips: [],
    };
  if (plans)
    figures.plans = {
      value: n(plans.active),
      description: pick('باقات متاحة للبيع', 'Packages on sale'),
      chips: [],
    };
  if (leads)
    figures.leads = {
      value: n(leads.open),
      description: pick('قيد المتابعة', 'Being followed up'),
      chips: some(leads.followUpsDue, {
        label: pick(
          `${n(leads.followUpsDue)} متابعة مستحقة`,
          `${n(leads.followUpsDue)} follow-ups due`,
        ),
        tone: 'warn',
      }),
    };
  if (team)
    figures.staffUsers = {
      value: n(team.staff),
      description: pick('حسابات الموظفين النشطة', 'Active staff accounts'),
      chips: some(team.trainers, {
        label: pick(`${n(team.trainers)} مدرب`, `${n(team.trainers)} trainers`),
        tone: 'info',
      }),
    };
  return figures;
}
