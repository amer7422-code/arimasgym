import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, TextField } from "../../shared/ui/Controls";
import {
  feedbackKpiItems,
  KpiRatingStars,
  KpiStatCards,
} from "../../shared/ui/KpiStatCards";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { addDaysIso, isoDay, query } from "../hr/hrShared";
import {
  CATEGORIES,
  feedbackError,
  numberText,
  say,
  type FeedbackFigures,
} from "./feedbackShared";

// CARE-01: the six cards the owner specified above the list (the last 30 days), and the analytics for the days chosen:
// what the cases are about, how long an answer takes and who answers.
type Props = {
  branchId: string;
  isArabic: boolean;
  /** Changes when a case was written or changed, so the figures read again. */
  version: number;
};

function useFigures(
  { branchId, isArabic, version }: Props,
  from: string,
  to: string,
) {
  const [data, setData] = useState<FeedbackFigures | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    if (!from || !to || to < from) return;
    const mine = (turn.current += 1);
    try {
      const answer = await apiRequest<FeedbackFigures>(
        `/feedback/figures${query({ branchId, from, to })}`,
      );
      if (mine !== turn.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === turn.current)
        setError(
          feedbackError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل الأرقام." : "Could not load the figures.",
          ),
        );
    }
  }, [branchId, from, to, isArabic, version]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, load };
}

const ENGLISH: Record<string, string> = {
  "feedback.total": "All cases",
  "feedback.unread": "Not read yet",
  "feedback.complaints": "Complaints",
  "feedback.suggestions": "Suggestions",
  "feedback.ratings": "Ratings",
  "feedback.averageRating": "Average rating",
};

/** The cards above the list. While they load, or if they cannot, the list stands without them. */
export function FeedbackCards(props: Props) {
  const { isArabic } = props;
  const [today] = useState(() => isoDay(new Date()));
  const { data } = useFigures(props, addDaysIso(today, -29), today);
  if (!data) return null;
  const items = feedbackKpiItems(data, isArabic ? "ar-EG" : "en-GB");
  return (
    <div className="space-y-2">
      <KpiStatCards
        aria-label={
          isArabic
            ? "أرقام الشكاوى والمقترحات"
            : "Figures of complaints and suggestions"
        }
        dir={isArabic ? "rtl" : "ltr"}
        items={
          isArabic
            ? items
            : items.map((item) => ({
                ...item,
                label: ENGLISH[item.id] ?? item.label,
                extra: item.extra && (
                  <KpiRatingStars
                    label={
                      data.averageRating === null
                        ? "No ratings yet"
                        : `Average rating ${item.value} of 5`
                    }
                    value={data.averageRating ?? 0}
                  />
                ),
              }))
        }
        locale={isArabic ? "ar-EG" : "en-GB"}
      />
      <p className="text-xs text-slate-500">
        {isArabic
          ? "ما سُجّل آخر 30 يوماً، والتقييم رأي الأعضاء في الرد."
          : "What was recorded in the last 30 days. Ratings are what members said about the answer."}
      </p>
    </div>
  );
}

export function FeedbackAnalytics(props: Props) {
  const { isArabic } = props;
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [today] = useState(() => isoDay(new Date()));
  const [from, setFrom] = useState(() => addDaysIso(today, -29));
  const [to, setTo] = useState(today);
  const { data, error, load } = useFigures(props, from, to);
  const number = (value: number) => numberText(value, isArabic);
  const decimal = (value: number) =>
    numberText(value, isArabic, { maximumFractionDigits: 1 });
  const mostCategory = Math.max(
    0,
    ...(data?.categories ?? []).map((c) => c.complaints + c.suggestions),
  );
  const mostHandled = Math.max(
    0,
    ...(data?.handlers ?? []).map((h) => h.open + h.closed),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-xl">
        <TextField
          error={
            to < from
              ? p("البداية بعد النهاية.", "The start is after the end.")
              : undefined
          }
          label={p("من", "From")}
          max={to || undefined}
          onChange={(e) => setFrom(e.target.value)}
          type="date"
          value={from}
        />
        <TextField
          label={p("إلى", "To")}
          max={today}
          min={from || undefined}
          onChange={(e) => setTo(e.target.value)}
          type="date"
          value={to}
        />
      </div>
      {error ? (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      ) : !data ? (
        <LoadingState label={p("جارٍ تحميل الأرقام…", "Loading…")} />
      ) : data.total === 0 && data.visitRatings === 0 ? (
        <EmptyState
          description={p(
            "لم تُسجّل شكوى أو مقترح في هذه الأيام.",
            "No complaint or suggestion was recorded in these days.",
          )}
          icon={<AppIcon name="suggestions" variant="tile" />}
          title={p("لا أرقام لهذه الفترة", "No figures for this period")}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="space-y-3">
            <h2 className="font-bold">
              {p("سرعة الرد", "How answers are going")}
            </h2>
            <ul className="divide-y divide-slate-100 text-sm">
              <Line label={p("كل ما سُجّل", "Recorded")}>
                {number(data.total)}
              </Line>
              <Line label={p("مفتوحة الآن", "Open now")}>
                {number(data.open)}
              </Line>
              <Line label={p("تأخر الرد عليها", "Past their day")}>
                {number(data.overdue)}
              </Line>
              <Line label={p("متوسط أيام الرد", "Average days to answer")}>
                {data.averageDaysToClose === null
                  ? "—"
                  : decimal(data.averageDaysToClose)}
              </Line>
              <Line label={p("رأي الأعضاء في الرد", "Rating of the answers")}>
                {data.averageRating === null
                  ? "—"
                  : p(
                      `${decimal(data.averageRating)} من ${number(5)} (${number(data.ratings)})`,
                      `${decimal(data.averageRating)} of 5 (${number(data.ratings)})`,
                    )}
              </Line>
              <Line label={p("رأي الضيوف في الزيارة", "Guests' visit rating")}>
                {data.averageVisitRating === null
                  ? "—"
                  : p(
                      `${decimal(data.averageVisitRating)} من ${number(5)} (${number(data.visitRatings)})`,
                      `${decimal(data.averageVisitRating)} of 5 (${number(data.visitRatings)})`,
                    )}
              </Line>
            </ul>
          </Panel>
          {data.categories.length > 0 && (
            <Panel className="space-y-3">
              <h2 className="font-bold">
                {p("عن ماذا يتكلمون", "What they are about")}
              </h2>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.categories.map((row) => (
                  <li className="space-y-1 py-2" key={row.category}>
                    <span className="flex items-center justify-between gap-3">
                      <span className="font-semibold">
                        {say(CATEGORIES[row.category], isArabic)}
                      </span>
                      <span className="text-slate-600 tabular-nums">
                        {p(
                          `شكاوى ${number(row.complaints)} · مقترحات ${number(row.suggestions)}`,
                          `${number(row.complaints)} complaints · ${number(row.suggestions)} suggestions`,
                        )}
                      </span>
                    </span>
                    {data.categories.length > 1 && (
                      <LevelBar
                        kind="compare"
                        max={mostCategory}
                        value={row.complaints + row.suggestions}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {data.handlers.length > 0 && (
            <Panel className="space-y-3">
              <h2 className="font-bold">
                {p("من يتابعها", "Who handles them")}
              </h2>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.handlers.map((row) => (
                  <li className="space-y-1 py-2" key={row.id}>
                    <span className="flex items-center justify-between gap-3">
                      <span className="min-w-0 font-semibold" dir="auto">
                        {row.name ?? p("بلا اسم", "No name")}
                      </span>
                      <span className="text-slate-600 tabular-nums">
                        {p(
                          `مفتوحة ${number(row.open)} · مغلقة ${number(row.closed)}`,
                          `${number(row.open)} open · ${number(row.closed)} closed`,
                        )}
                      </span>
                    </span>
                    {data.handlers.length > 1 && (
                      <LevelBar
                        kind="compare"
                        max={mostHandled}
                        value={row.open + row.closed}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}

function Line({ label, children }: { label: string; children: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span>{label}</span>
      <span className="font-bold tabular-nums">{children}</span>
    </li>
  );
}
