import { formatNumber } from "../../shared/formatters";
import { StatusBadge } from "../../shared/ui/Controls";
import { LevelBar, ProgressRing } from "../../shared/ui/Shapes";
import { momentText } from "../people/peopleShared";
import { localeOf, say } from "../targets/targetsShared";
import ReviewFactsList from "./ReviewFactsList";
import {
  averageText,
  averageTone,
  changeWords,
  itemName,
  outOfText,
  scoreWord,
  stateWords,
  TOP_SCORE,
  type ReviewDetail,
} from "./reviewsShared";

// REVIEWS-01: a review to read: the employee's own, or a shared one.
export default function ReviewView({
  detail,
  isArabic,
}: {
  detail: ReviewDetail;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { review, own, state } = detail;
  const words = stateWords(state, own);
  const change = review
    ? changeWords(review.average, detail.previousAverage, isArabic)
    : null;
  if (!review)
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-500">
          {p("لا تقييم لهذا الشهر.", "No review for this month.")}
        </p>
        {detail.facts && (
          <ReviewFactsList facts={detail.facts} isArabic={isArabic} />
        )}
      </div>
    );

  const texts = [
    { label: p("نقاط القوة", own ? "What you do well" : "What they do well"), text: review.strengths },
    {
      label: p("ما يحتاج تحسيناً", "What to work on"),
      text: review.improvements,
    },
    {
      label: p(
        "ملاحظة للإدارة، لا يراها الموظف",
        "Note for the management, not shown to the employee",
      ),
      text: review.privateNote,
    },
    { label: own
        ? p("ردك", "Your reply")
        : p("رد الموظف", "The employee's reply"), text: review.reply },
  ].filter((one) => one.text);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        {review.average !== null && (
          <ProgressRing
            centre={averageText(review.average, isArabic)}
            label={outOfText(review.average, isArabic)}
            max={TOP_SCORE}
            tone={averageTone(review.average)}
            value={review.average}
          />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <StatusBadge status={state} tone={words.tone}>
            {say(words, isArabic)}
          </StatusBadge>
          {change && <p className="text-sm text-slate-500">{change}</p>}
          <p className="text-xs text-slate-500">
            {review.writtenBy.name &&
              p(`كتبه ${review.writtenBy.name}`, `By ${review.writtenBy.name}`)}
            {review.sharedAt && (
              <>
                {review.writtenBy.name && " · "}
                {p("تمت مشاركته ", "Shared ")}
                <bdi>{momentText(review.sharedAt, isArabic)}</bdi>
              </>
            )}
            {review.readAt && (
              <>
                {" · "}
                {p("تمت قراءته ", "Read ")}
                <bdi>{momentText(review.readAt, isArabic)}</bdi>
              </>
            )}
          </p>
        </div>
      </div>
      <ul className="space-y-3">
        {review.scores.map((one) => (
          <li key={one.criterionId}>
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-bold">{itemName(one, isArabic)}</span>
              <span className="text-slate-500">
                {formatNumber(one.score, localeOf(isArabic))} {p("من", "of")}{" "}
                {formatNumber(TOP_SCORE, localeOf(isArabic))} ·{" "}
                {scoreWord(one.score, isArabic)}
              </span>
            </p>
            <LevelBar kind="compare" max={TOP_SCORE} value={one.score} />
            {one.note && (
              <p className="mt-1 text-sm text-slate-600" dir="auto">
                {one.note}
              </p>
            )}
          </li>
        ))}
      </ul>
      {texts.map((one) => (
        <section key={one.label}>
          <h3 className="text-sm font-bold">{one.label}</h3>
          <p className="mt-1 whitespace-pre-line text-sm" dir="auto">
            {one.text}
          </p>
        </section>
      ))}
      {detail.facts && (
        <ReviewFactsList facts={detail.facts} isArabic={isArabic} />
      )}
    </div>
  );
}
