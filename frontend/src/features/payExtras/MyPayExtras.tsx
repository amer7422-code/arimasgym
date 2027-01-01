import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { durationText, query } from "../hr/hrShared";
import { money } from "../targets/targetsShared";
import MonthStepper from "./MonthStepper";
import {
  OVERTIME_WORDS,
  PAY_EXTRAS_HASH,
  PAY_EXTRA_READERS,
  clockText,
  dayNightText,
  monthsText,
  payExtraError,
  payslipText,
  workDay,
  type MyPayExtrasData,
} from "./payExtrasShared";

// PAY-EXTRAS-01: the reader's own overtime of a month and where each day stands, with the fixed allowances of their salary.
// It stands on the page, and in "حضوري" in a short form that stays away while there is nothing to say.

type Props = { isArabic: boolean; compact?: boolean };
const SHORT = 3;

export default function MyPayExtras({ isArabic, compact = false }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { hasPermission } = useAuth();
  const allowed = hasPermission("overtime.own");
  const decides = PAY_EXTRA_READERS.some(
    (code) => code !== "overtime.own" && hasPermission(code),
  );
  const [month, setMonth] = useState<string | null>(null);
  const [thisMonth, setThisMonth] = useState<string>();
  const [data, setData] = useState<MyPayExtrasData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A slow answer about another month never replaces the newer one.
  const version = useRef(0);

  const load = useCallback(async () => {
    if (!allowed) return;
    const mine = ++version.current;
    try {
      const answer = await apiRequest<MyPayExtrasData>(
        `/overtime/me${query({ month: month ?? undefined })}`,
      );
      if (mine !== version.current) return;
      setData(answer);
      if (month === null) setThisMonth(answer.month);
      setError(null);
    } catch (reason) {
      if (mine !== version.current) return;
      setError(
        payExtraError(
          reason,
          isArabic,
          isArabic
            ? "تعذر تحميل إضافيك وبدلاتك."
            : "Could not load your overtime and allowances.",
        ),
      );
    }
  }, [allowed, month, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(load, { enabled: allowed });

  if (!allowed) return null;
  const nothing =
    data !== null && data.overtime.length === 0 && data.allowances.length === 0;
  // Nothing to say on a page that is about something else.
  if (compact && (!data || nothing)) return null;
  // Whoever decides the others' without working shifts here has none of their own.
  if (data && nothing && decides && month === null) return null;

  const days = compact ? data?.overtime.slice(0, SHORT) : data?.overtime;
  const figures = data && [
    {
      label: p("ينتظر الموافقة", "Waiting for approval"),
      value: durationText(data.waitingMinutes, isArabic),
    },
    {
      label: p("تمت الموافقة عليه", "Approved"),
      value: durationText(data.approvedMinutes, isArabic),
    },
  ];

  return (
    <Panel>
      <section aria-labelledby="my-pay-extras" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black" id="my-pay-extras">
            {p("إضافيّ وبدلاتي", "My overtime and allowances")}
          </h2>
          {compact ? (
            <Button
              onClick={() => {
                window.location.hash = PAY_EXTRAS_HASH;
              }}
              size="sm"
              variant="tertiary"
            >
              {p("التفاصيل", "Details")}
            </Button>
          ) : (
            <MonthStepper
              isArabic={isArabic}
              month={month ?? data?.month}
              onChange={setMonth}
              thisMonth={thisMonth}
            />
          )}
        </div>
        {error && (
          <InlineAlert
            action={
              <Button onClick={() => void load()} size="sm" variant="secondary">
                {p("إعادة المحاولة", "Try again")}
              </Button>
            }
            message={error}
          />
        )}
        {!data && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={2} />
        )}
        {figures &&
          data &&
          (data.overtimeEnabled || data.overtime.length > 0) && (
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              {figures.map((one) => (
                <div key={one.label}>
                  <dt className="text-sm text-slate-500">{one.label}</dt>
                  <dd className="text-xl font-black tabular-nums">
                    {one.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        {data && !compact && data.overtime.length === 0 && (
          <p className="text-sm text-slate-600">
            {data.overtimeEnabled
              ? p(
                  "لا يوجد عمل إضافي في هذا الشهر. يُحسب من حضورك بعد نهاية الوردية التي تسمح به.",
                  "No overtime this month. It is counted from your attendance after a shift that allows it.",
                )
              : p(
                  "العمل الإضافي متوقف في فرعك الآن.",
                  "Overtime is off at your branch.",
                )}
          </p>
        )}
        {days && days.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {days.map((day) => {
              const words = OVERTIME_WORDS[day.state];
              const slip = payslipText(day, isArabic);
              return (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                  key={day.id ?? day.shiftId ?? day.from}
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">
                      {workDay(day.workDate, isArabic)} ·{" "}
                      {durationText(
                        day.state === "APPROVED"
                          ? day.approvedMinutes
                          : day.minutes,
                        isArabic,
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {clockText(day, isArabic)}
                      {day.state === "APPROVED" &&
                        ` · ${dayNightText(day, isArabic)}`}
                    </p>
                    {day.state === "APPROVED" &&
                      day.approvedMinutes < day.minutes && (
                        <p className="text-xs text-slate-500">
                          {p(
                            `سجّل الحضور ${durationText(day.minutes, true)}`,
                            `The attendance counted ${durationText(day.minutes, false)}`,
                          )}
                        </p>
                      )}
                    {slip && <p className="text-xs text-slate-500">{slip}</p>}
                    {day.note && (
                      <p
                        className={`text-xs ${day.state === "REJECTED" ? "text-rose-700" : "text-slate-500"}`}
                      >
                        {day.note}
                      </p>
                    )}
                  </div>
                  <StatusBadge status={words.symbol} tone={words.tone}>
                    {words[isArabic ? "ar" : "en"]}
                  </StatusBadge>
                </li>
              );
            })}
          </ul>
        )}
        {data && data.allowances.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold">
              {p("بدلاتي الثابتة", "My fixed allowances")}
            </h3>
            <ul className="space-y-1 text-sm">
              {data.allowances.map((one) => (
                <li
                  className="flex items-baseline justify-between gap-3"
                  key={one.id}
                >
                  <span className="min-w-0">
                    {one.name}
                    <span className="text-xs text-slate-500">
                      {" · "}
                      {monthsText(one, isArabic)}
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-bold tabular-nums">
                    {money(one.amount, one.currency, isArabic)}
                  </span>
                </li>
              ))}
            </ul>
            {!data.allowancesEnabled && (
              <p className="text-xs text-slate-500">
                {p(
                  "البدلات متوقفة في فرعك الآن، فلا تدخل كشف الراتب.",
                  "Allowances are off at your branch now, so they are not on the payslip.",
                )}
              </p>
            )}
          </div>
        )}
      </section>
    </Panel>
  );
}
