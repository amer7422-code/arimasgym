import { formatCurrency } from "../../shared/formatters";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { BarSeries, ChangeMark } from "../../shared/ui/Charts";
import { Panel } from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";
import {
  cents,
  fromCents,
  localeOf,
  money,
  monthText,
} from "../targets/targetsShared";
import {
  AccountButton,
  Amount,
  Answer,
  Notice,
  type OpenLedger,
} from "./AccountingParts";
import type { Overview, OverviewCurrency } from "./accountingShared";
import { useAccounting } from "./useAccounting";

// ACC-02: the first look: this month's result beside last month's, where the money is, what is owed both ways, and what
// waits for somebody.
type Props = {
  branchId?: string;
  layout: ScreenLayout;
  isArabic: boolean;
  canClose: boolean;
  onOpenLedger: OpenLedger;
  onOpenWaiting: () => void;
  onOpenMonths?: () => void;
  onOpenStatements?: () => void;
};

export default function OverviewTab({
  branchId,
  layout,
  isArabic,
  canClose,
  onOpenLedger,
  onOpenWaiting,
  onOpenMonths,
  onOpenStatements,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const read = useAccounting<Overview>({
    group: `overview:${branchId ?? "all"}`,
    path: `/accounting/overview${query({ branchId })}`,
    isArabic,
    fallback: p("تعذر تحميل المحاسبة.", "Could not load the accounts."),
  });

  return (
    <Answer isArabic={isArabic} read={read}>
      {(data) => (
        <div className="space-y-5">
          {data.journalsWaiting > 0 && (
            <Notice
              action={
                <Button onClick={onOpenWaiting} size="sm" variant="secondary">
                  {p("عرضها", "Show them")}
                </Button>
              }
            >
              {data.journalsWaiting === 1
                ? p("قيد واحد ينتظر الموافقة", "One journal waits for approval")
                : p(
                    `القيود التي تنتظر الموافقة: ${data.journalsWaiting}`,
                    `Journals waiting for approval: ${data.journalsWaiting}`,
                  )}
            </Notice>
          )}
          {data.monthToClose && canClose && onOpenMonths && (
            <Notice
              action={
                <Button onClick={onOpenMonths} size="sm" variant="secondary">
                  {p("فتح الأشهر", "Open the months")}
                </Button>
              }
            >
              {p(
                `${monthText(data.monthToClose, true)} انتهى ولم يُغلق. الإغلاق اختياري، ويمنع تغيير أرقامه.`,
                `${monthText(data.monthToClose, false)} is over and not closed. Closing is optional, and keeps its figures as they are.`,
              )}
            </Notice>
          )}
          {data.currencies.map((one) => (
            <CurrencyPanel
              isArabic={isArabic}
              key={one.currency}
              layout={layout}
              month={data.month}
              one={one}
              onOpenLedger={onOpenLedger}
              onOpenStatements={onOpenStatements}
            />
          ))}
        </div>
      )}
    </Answer>
  );
}

function CurrencyPanel({
  one,
  month,
  layout,
  isArabic,
  onOpenLedger,
  onOpenStatements,
}: {
  one: OverviewCurrency;
  month: string;
  layout: ScreenLayout;
  isArabic: boolean;
  onOpenLedger: OpenLedger;
  onOpenStatements?: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = localeOf(isArabic);
  const change = cents(one.month.net) - cents(one.previousMonth.net);
  const figures = [
    {
      label: p("إيرادات الشهر", "Revenue this month"),
      value: one.month.revenue,
    },
    {
      label: p("مصروفات الشهر", "Expenses this month"),
      value: one.month.expenses,
    },
    {
      label: p("مستحق على الأعضاء", "Members owe the club"),
      value: one.receivables,
    },
    { label: p("مستحق على النادي", "The club owes"), value: one.payables },
  ];
  const mostCash = Math.max(0, ...one.cash.map((row) => Number(row.amount)));
  const totals = { currency: one.currency, isArabic };

  return (
    <Panel className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-500">
            {p(
              `صافي ${monthText(month, true)} حتى اليوم`,
              `Net of ${monthText(month, false)} so far`,
            )}
          </h2>
          <p className="text-3xl font-black">
            <Amount value={one.month.net} {...totals} />
          </p>
          <p className="text-sm text-slate-500">
            <ChangeMark
              change={change}
              isArabic={isArabic}
              text={formatCurrency(
                fromCents(Math.abs(change)),
                one.currency,
                locale,
              )}
            />{" "}
            {p("عن الشهر السابق كله", "on the whole month before")}
          </p>
        </div>
        {onOpenStatements && (
          <Button onClick={onOpenStatements} size="sm" variant="secondary">
            {p("قائمة الدخل", "Income statement")}
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className="text-xs text-slate-500">{figure.label}</dt>
            <dd className="text-lg font-black">
              <Amount value={figure.value} {...totals} />
            </dd>
          </div>
        ))}
      </dl>
      {isShown(layout, "columns", "cashAccounts") && one.cash.length > 0 && (
        <section
          aria-label={p("أين المال الآن", "Where the money is")}
          className="border-t border-slate-100 pt-4"
        >
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-extrabold">
              {p("أين المال الآن", "Where the money is")}
            </h3>
            <p className="font-black">
              <Amount value={one.cashTotal} {...totals} />
            </p>
          </div>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {one.cash.map((row) => (
              <li
                className="flex items-center justify-between gap-3"
                key={row.code}
              >
                <AccountButton
                  account={row}
                  isArabic={isArabic}
                  onOpen={() => onOpenLedger(row.code)}
                />
                <span className="min-w-36 shrink-0 text-end">
                  <Amount value={row.amount} {...totals} />
                  <LevelBar
                    kind="compare"
                    max={Math.max(1, mostCash)}
                    value={Math.max(0, Number(row.amount))}
                  />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {isShown(layout, "columns", "trend") && (
        <BarSeries
          bars={one.trend.map((row) => ({
            key: row.month,
            label: p(
              `${monthText(row.month, true)}، الصافي ${money(row.net, one.currency, true)}`,
              `${monthText(row.month, false)}, net ${money(row.net, one.currency, false)}`,
            ),
            short: monthText(row.month, isArabic, "short"),
            value: Number(row.revenue),
          }))}
          isArabic={isArabic}
          locale={locale}
          name={p("الإيرادات شهراً بشهر", "Revenue month by month")}
          summary={p(
            "إيرادات آخر ستة أشهر، ومعها صافي كل شهر.",
            "Revenue of the last six months, with each month's net.",
          )}
          valueText={(value) =>
            money(fromCents(Math.round(value * 100)), one.currency, isArabic)
          }
        />
      )}
    </Panel>
  );
}
