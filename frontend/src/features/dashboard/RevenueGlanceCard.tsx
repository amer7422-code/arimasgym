import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, LoaderCircle } from 'lucide-react';
import { AlertCircle } from '../../shared/ui/solidGlyphs';
import IconFrame from '../../shared/ui/IconFrame';
import { apiRequest } from '../../api/client';
import {
  formatCurrency,
  formatDate,
  formatNumber,
} from '../../shared/formatters';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';

type Amounts = { revenue: string; expenses: string; net: string };
export type RevenueGlance = {
  branchId: string;
  currency: string;
  today: Amounts & { date: string };
  month: Amounts & { from: string; to: string };
  previous: Amounts & { from: string; to: string };
  change: {
    revenue: number | null;
    expenses: number | null;
    net: number | null;
  };
  daily: { date: string; revenue: string }[];
  otherCurrencies: string[];
};

type Props = {
  isArabic: boolean;
  branchId: string;
  onOpenReport: () => void;
  paused?: boolean;
  dragHandle?: ReactNode;
};

const BAR = 10;
const CHART_HEIGHT = 40;

/**
 * DASH-LOOK-01: the revenue card at the top of the dashboard, as in the owner's picture: today, this month with the
 * change against the same days of last month, and a bar for each day. Every amount comes from GET /reports/revenue-glance
 * (report.view); the browser only scales the bars.
 */
export default function RevenueGlanceCard({
  isArabic,
  branchId,
  onOpenReport,
  paused = false,
  dragHandle,
}: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [data, setData] = useState<RevenueGlance | null>(null);
  const [failed, setFailed] = useState(false);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const request = quiet ? version.current : ++version.current;
      if (!quiet) {
        setData(null);
        setFailed(false);
      }
      try {
        const result = await apiRequest<RevenueGlance>(
          `/reports/revenue-glance?branchId=${encodeURIComponent(branchId)}`,
        );
        if (request !== version.current) return;
        // An answer without the figures is a failure, never a card of empty amounts.
        if (!result?.month || !result.daily) throw new Error('Unexpected revenue answer');
        setData(result);
        setFailed(false);
      } catch (reason) {
        if (quiet) throw reason;
        if (request === version.current) setFailed(true);
      }
    },
    [branchId],
  );

  useEffect(() => {
    void load();
    return () => {
      version.current += 1;
    };
  }, [load]);
  useAutoRefresh(() => load(true), { enabled: !paused && data !== null });

  const money = (value: string) =>
    data ? formatCurrency(value, '', locale).trim() : value;

  function change(value: number | null, goodWhenUp: boolean) {
    if (value === null || value === 0) return null;
    const up = value > 0;
    const Arrow = up ? ArrowUp : ArrowDown;
    const amount = `${formatNumber(Math.abs(value), locale, { maximumFractionDigits: 1 })}%`;
    return (
      <span
        className="dash-chip"
        data-tone={up === goodWhenUp ? 'good' : 'bad'}
      >
        <Arrow aria-hidden="true" className="h-3 w-3" />
        <span className="sr-only">
          {up ? pick('زيادة', 'Up') : pick('انخفاض', 'Down')}
        </span>
        <span className="tabular-nums" dir="ltr">
          {amount}
        </span>
        {pick('مقابل الشهر الماضي', 'vs last month')}
      </span>
    );
  }

  function figure(
    label: string,
    value: string,
    tone: 'good' | 'bad' | 'plain',
    chip: ReactNode = null,
  ) {
    return (
      <div className="dash-figure">
        <p className="dash-figure-label">{label}</p>
        <p className="dash-figure-value" data-tone={tone}>
          <bdi dir="ltr">{money(value)}</bdi>
        </p>
        {chip}
      </div>
    );
  }

  const netTone = (value: string) => (value.startsWith('-') ? 'bad' : 'good');

  return (
    <article className="dash-glance" data-testid="revenue-glance">
      <header className="dash-glance-head">
        <IconFrame className="shrink-0" name="growth" size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-black text-slate-950">
            {pick('لمحة الإيرادات', 'Revenue at a glance')}
          </h2>
          <p className="mt-1 text-xs leading-6 text-slate-500">
            {pick(
              'من القيود المسجّلة في دفتر الفرع. المصروفات هي ما سُجّل منها في النظام.',
              "From the branch's posted entries. Expenses are those recorded in the system.",
            )}
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            className="dash-report-link"
            onClick={onOpenReport}
            type="button"
          >
            {pick('عرض التقرير الكامل', 'Full report')}
            <ArrowLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
          </button>
          {dragHandle}
        </div>
      </header>

      {failed ? (
        <p
          className="flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-800"
          role="alert"
        >
          <AlertCircle aria-hidden="true" className="h-4 w-4" />
          {pick('تعذر تحميل الإيرادات.', 'Revenue could not be loaded.')}
          <button
            className="font-bold underline"
            onClick={() => void load()}
            type="button"
          >
            {pick('إعادة المحاولة', 'Retry')}
          </button>
        </p>
      ) : !data ? (
        <p
          className="flex items-center gap-2 p-4 text-sm text-slate-500"
          role="status"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {pick('جارٍ تحميل الإيرادات…', 'Loading revenue…')}
        </p>
      ) : (
        <>
          <h3 className="dash-glance-period">{pick('اليوم', 'Today')}</h3>
          <div className="dash-figures">
            {figure(pick('إيراد', 'Revenue'), data.today.revenue, 'good')}
            {figure(pick('المصروفات', 'Expenses'), data.today.expenses, 'bad')}
            {figure(
              pick('الصافي', 'Net'),
              data.today.net,
              netTone(data.today.net),
            )}
          </div>
          <h3 className="dash-glance-period">
            {pick('هذا الشهر', 'This month')}{' '}
            <bdi className="font-semibold text-slate-500">
              ({data.currency})
            </bdi>
          </h3>
          <div className="dash-figures">
            {figure(
              pick('إجمالي الإيرادات', 'Total revenue'),
              data.month.revenue,
              'plain',
              change(data.change.revenue, true),
            )}
            {figure(
              pick('إجمالي المصروفات', 'Total expenses'),
              data.month.expenses,
              'plain',
              change(data.change.expenses, false),
            )}
            {figure(
              pick('صافي الربح', 'Net profit'),
              data.month.net,
              netTone(data.month.net),
              change(data.change.net, true),
            )}
          </div>
          <DailyBars
            currency={data.currency}
            daily={data.daily}
            isArabic={isArabic}
            locale={locale}
          />
          <p className="mt-2 text-xs leading-6 text-slate-500">
            {pick(
              `المقارنة بالأيام نفسها من الشهر الماضي، حتى ${formatDate(data.previous.to, locale, { day: "numeric", month: "long", timeZone: "UTC" })}.`,
              `Compared with the same days of last month, up to ${formatDate(data.previous.to, locale, { day: "numeric", month: "long", timeZone: "UTC" })}.`,
            )}
            {data.otherCurrencies.length > 0 &&
              ` ${pick("توجد حركات بعملات أخرى في التقرير الكامل:", "Entries in other currencies are in the full report:")} ${data.otherCurrencies.join("، ")}.`}
          </p>
        </>
      )}
    </article>
  );
}

/** One bar per day of the month so far. In Arabic the first day is on the right. */
export function DailyBars({
  daily,
  currency,
  isArabic,
  locale,
}: {
  daily: RevenueGlance['daily'];
  currency: string;
  isArabic: boolean;
  locale: string;
}) {
  const amounts = daily.map((day) => Math.max(0, Number(day.revenue) || 0));
  const highest = Math.max(...amounts, 0);
  const label = isArabic
    ? `إيراد كل يوم من هذا الشهر، ${formatNumber(daily.length, locale)} يوماً`
    : `Revenue for each day of this month, ${daily.length} days`;
  return (
    <div className="dash-bars">
      <svg
        aria-label={label}
        className="block h-12 w-full"
        preserveAspectRatio="none"
        role="img"
        viewBox={`0 0 ${daily.length * BAR} ${CHART_HEIGHT}`}
      >
        {daily.map((day, index) => {
          // A day with nothing posted keeps a thin line, so the days stay countable.
          const height =
            highest > 0
              ? Math.max(1, ((amounts[index] ?? 0) / highest) * CHART_HEIGHT)
              : 1;
          const slot = isArabic ? daily.length - 1 - index : index;
          return (
            <rect
              className="dash-bar"
              data-today={index === daily.length - 1 || undefined}
              height={height}
              key={day.date}
              width={BAR - 1.5}
              x={slot * BAR + 0.75}
              y={CHART_HEIGHT - height}
            >
              <title>{`${formatDate(day.date, locale, { dateStyle: "medium", timeZone: "UTC" })}: ${formatCurrency(day.revenue, currency, locale)}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}
