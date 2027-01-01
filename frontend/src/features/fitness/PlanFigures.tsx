import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatDate, formatNumber } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import { BarSeries } from "../../shared/ui/Charts";
import { Button, SelectField } from "../../shared/ui/Controls";
import { KpiStatCards } from "../../shared/ui/KpiStatCards";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";
import { fitnessError, type Kind, type PlanFigures } from "./fitnessShared";

// FIT-PLANS-02: the figures over the members' plans of one kind: four cards above the list, and a part of their own with
// the plans by month, who writes them, what they hold and, for meals, their calories.
type Props = {
  kind: Kind;
  branchId: string;
  isArabic: boolean;
  /** Changes when a plan was written, so the figures read again. */
  version: number;
};
const localeOf = (isArabic: boolean) => (isArabic ? "ar-EG" : "en-GB");

function useFigures(
  { kind, branchId, isArabic, version }: Props,
  days: number,
) {
  const [data, setData] = useState<PlanFigures | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = (turn.current += 1);
    try {
      const answer = await apiRequest<PlanFigures>(
        `/fitness/plans/figures${query({ branchId, kind, days: String(days) })}`,
      );
      if (mine !== turn.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === turn.current)
        setError(
          fitnessError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل الأرقام." : "Could not load the figures.",
          ),
        );
    }
  }, [branchId, kind, days, isArabic, version]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, load };
}

/** The share of members with a running subscription who have a plan, in words. Null when nobody has a subscription. */
function coverText(data: PlanFigures, isArabic: boolean): string | null {
  if (data.subscribedMembers === 0) return null;
  const share = formatNumber(
    data.membersWithPlan / data.subscribedMembers,
    localeOf(isArabic),
    { style: "percent", maximumFractionDigits: 0 },
  );
  return isArabic
    ? `${share} من أصحاب الاشتراكات السارية`
    : `${share} of members with a running subscription`;
}

/** The cards above the list. While they load, or if they cannot, the list stands without them. */
export function PlanFigureCards(props: Props) {
  const { kind, isArabic } = props;
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { data } = useFigures(props, 30);
  if (!data) return null;
  const cover = coverText(data, isArabic);
  return (
    <KpiStatCards
      aria-label={p("أرقام الخطط", "Figures of the plans")}
      dir={isArabic ? "rtl" : "ltr"}
      items={[
        {
          id: "fitness.running",
          label: p("خطط جارية", "Running plans"),
          value: data.running,
          iconKey: "clipboardList",
          tone: "indigo",
        },
        {
          id: "fitness.members",
          label: p("أعضاء لديهم خطة", "Members with a plan"),
          value: data.membersWithPlan,
          iconKey: "users",
          tone: "emerald",
          extra: cover && (
            <span className="text-xs text-slate-500">{cover}</span>
          ),
        },
        kind === "MEAL"
          ? {
              id: "fitness.calories",
              label: p("متوسط السعرات في اليوم", "Average calories a day"),
              value: data.averageDailyCalories ?? "—",
              iconKey: "heart",
              tone: "amber",
            }
          : {
              id: "fitness.video",
              label: p("خطط فيها فيديو", "Plans with a video"),
              value: data.withVideo,
              iconKey: "lightbulb",
              tone: "amber",
            },
        {
          id: "fitness.week",
          label: p("كُتبت آخر 7 أيام", "Written in the last 7 days"),
          value: data.writtenThisWeek,
          iconKey: "calendarCheck",
          tone: "sky",
        },
      ]}
      locale={localeOf(isArabic)}
    />
  );
}

function CountList({
  rows,
  isArabic,
}: {
  rows: { key: string; name: string; count: number }[];
  isArabic: boolean;
}) {
  const most = Math.max(0, ...rows.map((r) => r.count));
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {rows.map((row) => (
        <li className="space-y-1 py-2" key={row.key}>
          <span className="flex items-center justify-between gap-3">
            <span className="min-w-0 font-semibold" dir="auto">
              {row.name}
            </span>
            <span className="tabular-nums text-slate-600">
              {formatNumber(row.count, localeOf(isArabic))}
            </span>
          </span>
          {rows.length > 1 && (
            <LevelBar kind="compare" max={most} value={row.count} />
          )}
        </li>
      ))}
    </ul>
  );
}

const PERIODS = [7, 30, 90] as const;

export function PlanAnalytics(props: Props) {
  const { kind, isArabic } = props;
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = localeOf(isArabic);
  const [days, setDays] = useState(30);
  const { data, error, load } = useFigures(props, days);
  const month = (value: string, style: "long" | "short") =>
    formatDate(`${value}-01T00:00:00Z`, locale, {
      month: style,
      ...(style === "long" ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
  const number = (value: number) => formatNumber(value, locale);
  const plansText = (count: number) =>
    p(
      `عدد الخطط ${number(count)}`,
      `${number(count)} plan${count === 1 ? "" : "s"}`,
    );

  if (error)
    return (
      <InlineAlert
        action={
          <Button onClick={() => void load()} size="sm" variant="secondary">
            {p("إعادة المحاولة", "Try again")}
          </Button>
        }
        message={error}
      />
    );
  if (!data)
    return <LoadingState label={p("جارٍ تحميل الأرقام…", "Loading…")} />;

  const cover = coverText(data, isArabic);
  const inMonths = data.months.reduce((sum, m) => sum + m.count, 0);
  if (data.running === 0 && data.written === 0 && inMonths === 0)
    return (
      <EmptyState
        description={p(
          "تظهر الأرقام هنا بعد كتابة أول خطة.",
          "The figures show here once the first plan is written.",
        )}
        icon={<AppIcon name="fitness" variant="tile" />}
        title={p("لا خطط بعد", "No plans yet")}
      />
    );

  return (
    <div className="space-y-4">
      <Panel className="space-y-2">
        <h2 className="font-bold">{p("من لديه خطة", "Who has a plan")}</h2>
        <p className="text-sm text-slate-600">
          {p(
            `${number(data.membersWithPlan)} من ${number(data.subscribedMembers)} عضواً باشتراك سارٍ لديهم خطة`,
            `${number(data.membersWithPlan)} of ${number(data.subscribedMembers)} members with a running subscription have a plan`,
          )}
        </p>
        <LevelBar
          kind="compare"
          max={data.subscribedMembers}
          value={data.membersWithPlan}
        />
        {cover && <p className="text-xs text-slate-500">{cover}</p>}
      </Panel>
      {inMonths > 0 && (
        <Panel className="space-y-3">
          <h2 className="font-bold">
            {p("الخطط الجديدة آخر 6 أشهر", "New plans in the last 6 months")}
          </h2>
          <BarSeries
            bars={data.months.map((m) => ({
              key: m.month,
              label: month(m.month, "long"),
              short: month(m.month, "short"),
              value: m.count,
            }))}
            isArabic={isArabic}
            locale={locale}
            name={p("الخطط الجديدة لكل شهر", "New plans by month")}
            summary={p(
              `كُتبت ${number(inMonths)} خطة في 6 أشهر.`,
              `${number(inMonths)} written in 6 months.`,
            )}
            valueText={plansText}
          />
        </Panel>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-bold">
              {p("من يكتب الخطط", "Who writes the plans")}
            </h2>
            <SelectField
              label={p("الفترة", "Period")}
              onChange={(e) => setDays(Number(e.target.value))}
              value={String(days)}
            >
              {PERIODS.map((n) => (
                <option key={n} value={n}>
                  {n === 7
                    ? p("آخر 7 أيام", "Last 7 days")
                    : p(`آخر ${n} يوماً`, `Last ${n} days`)}
                </option>
              ))}
            </SelectField>
          </div>
          <p className="text-sm text-slate-600">
            {plansText(data.written)}
            {data.fromPackage > 0 &&
              p(
                `، منها ${number(data.fromPackage)} مع باقة`,
                `, ${number(data.fromPackage)} of them with a package`,
              )}
          </p>
          <CountList
            isArabic={isArabic}
            rows={data.writers.map((w) => ({
              key: w.id,
              name: w.name ?? p("بلا اسم", "No name"),
              count: w.count,
            }))}
          />
        </Panel>
        {data.most.length > 0 && (
          <Panel className="space-y-3">
            <h2 className="font-bold">
              {kind === "MEAL"
                ? p("أكثر الوجبات في الخطط", "Meals most plans hold")
                : p("أكثر التمارين في الخطط", "Exercises most plans hold")}
            </h2>
            <CountList
              isArabic={isArabic}
              rows={data.most.map((m) => ({ key: m.name, ...m }))}
            />
          </Panel>
        )}
        {data.calorieBands.some((b) => b.count > 0) && (
          <Panel className="space-y-3">
            <h2 className="font-bold">
              {p("السعرات في اليوم", "Calories a day")}
            </h2>
            <CountList
              isArabic={isArabic}
              rows={data.calorieBands.map((b) => ({
                key: String(b.from),
                name:
                  b.to === null
                    ? p(`${number(b.from)} فأكثر`, `${number(b.from)} or more`)
                    : b.from === 0
                      ? p(
                          `أقل من ${number(b.to + 1)}`,
                          `Below ${number(b.to + 1)}`,
                        )
                      : p(
                          `من ${number(b.from)} إلى ${number(b.to)}`,
                          `${number(b.from)} to ${number(b.to)}`,
                        ),
                count: b.count,
              }))}
            />
            <p className="text-xs text-slate-500">
              {p(
                "تُحسب من الوجبات التي لها أرقام في المكتبة.",
                "Worked out from the meals that have figures in the library.",
              )}
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}
