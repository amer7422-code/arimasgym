import { formatDate } from "../../shared/formatters";
import { Button } from "../../shared/ui/Controls";
import { localeOf, say } from "../targets/targetsShared";
import BadgeMarks from "./BadgeMarks";
import PointsHistoryChart, { usePointsHistory } from "./PointsHistoryChart";
import {
  badgeName,
  countText,
  pointsText,
  SOURCES,
  SOURCE_WORDS,
  workText,
  type PointAward,
  type PointsRow,
  type PointValues,
} from "./staffPointsShared";

// POINTS-01: where one person's points of a month came from, what they were given and why, and the months before.
type Props = {
  branchId: string;
  row: PointsRow;
  /** The month these points are of, 2026-12: the chart opens on it. */
  month: string;
  values: PointValues;
  over: boolean;
  showsBadges: boolean;
  showsHistory: boolean;
  isArabic: boolean;
  onCancel?: (award: PointAward) => void;
};

export default function PointsDetail({
  branchId,
  row,
  month,
  values,
  over,
  showsBadges,
  showsHistory,
  isArabic,
  onCancel,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const history = usePointsHistory(
    showsHistory ? branchId : null,
    row.employee.employeeProfileId,
  );
  const line = "flex items-center justify-between gap-3 py-2.5";
  return (
    <div className="space-y-5 text-sm">
      <p className="text-2xl font-black tabular-nums">
        {pointsText(row.total, isArabic)}
      </p>
      <dl className="divide-y divide-slate-100">
        {SOURCES.filter((source) => values[source] > 0).map((source) => (
          <div className={line} key={source}>
            <dt>
              <span className="font-semibold">
                {say(SOURCE_WORDS[source], isArabic)}
              </span>
              <span className="block text-xs text-slate-500">
                {workText(row, source, isArabic)}
              </span>
            </dt>
            <dd className="font-bold tabular-nums">
              {countText(row.parts[source], isArabic)}
            </dd>
          </div>
        ))}
        <div className={line}>
          <dt className="font-semibold">
            {p("مع الشارات الممنوحة", "With the badges given")}
          </dt>
          <dd className="font-bold tabular-nums">
            {countText(row.given, isArabic)}
          </dd>
        </div>
      </dl>
      {showsBadges && (
        <section aria-label={p("شارات الشهر", "Badges of the month")}>
          <h3 className="mb-2 font-bold">
            {p("شارات الشهر", "Badges of the month")}
          </h3>
          <BadgeMarks badges={row.badges} isArabic={isArabic} />
          {!over && (
            <p className="mt-2 text-xs text-slate-500">
              {p(
                "شارات الالتزام والمهام والهدف والتقييم تُحسب بعد نهاية الشهر.",
                "The badges for being on time, tasks, the target and the review are decided once the month is over.",
              )}
            </p>
          )}
          {row.awards.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100">
              {row.awards.map((award) => (
                <li className={line} key={award.id}>
                  <span className="min-w-0">
                    <span className="font-semibold">
                      {badgeName(award.badge, isArabic)}
                      {award.points > 0 &&
                        ` · ${pointsText(award.points, isArabic)}`}
                    </span>
                    <span className="block break-words" dir="auto">
                      {award.reason}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {award.givenBy.name ?? p("الإدارة", "The management")}
                      {" · "}
                      {formatDate(award.givenAt, localeOf(isArabic))}
                    </span>
                  </span>
                  {award.canCancel && onCancel && (
                    <Button
                      onClick={() => onCancel(award)}
                      size="sm"
                      variant="secondary"
                    >
                      {p("سحب الشارة", "Take it back")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {showsHistory && (
        <PointsHistoryChart
          history={history}
          isArabic={isArabic}
          month={month}
        />
      )}
    </div>
  );
}
