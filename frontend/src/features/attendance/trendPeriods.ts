import { formatNumber } from "../../shared/formatters";

// APPLE-06: the server lists only the days, weeks or months that had someone at the door. A chart over time needs the
// quiet ones too, or two busy days a week apart would stand side by side. Days still ahead are left out.

export type TrendPeriod = {
  date: string;
  periodEnd: string;
  successfulVisits: number | null;
};
type GroupBy = "DAY" | "WEEK" | "MONTH";

const MOST_PERIODS = 400;

function move(date: string, groupBy: GroupBy, steps: 1 | -1): string {
  const day = new Date(`${date}T00:00:00Z`);
  if (groupBy === "MONTH") day.setUTCMonth(day.getUTCMonth() + steps);
  else day.setUTCDate(day.getUTCDate() + steps * (groupBy === "WEEK" ? 7 : 1));
  return day.toISOString().slice(0, 10);
}

function endOf(date: string, groupBy: GroupBy): string {
  if (groupBy === "DAY") return date;
  const next = new Date(`${move(date, groupBy, 1)}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() - 1);
  return next.toISOString().slice(0, 10);
}

/** Every period from `from` to `to`, or to today when that is earlier. A period the server did not list had no visits. */
export function fillTrend(
  trends: TrendPeriod[],
  groupBy: GroupBy,
  from: string,
  to: string,
  today: string,
): TrendPeriod[] {
  const first = trends[0];
  if (!first) return [];
  const known = new Map(trends.map((period) => [period.date, period]));
  const last = to < today ? to : today;
  let date = first.date;
  for (let step = 0; step < MOST_PERIODS; step += 1) {
    const before = move(date, groupBy, -1);
    if (endOf(before, groupBy) < from) break;
    date = before;
  }
  const periods: TrendPeriod[] = [];
  while (date <= last && periods.length < MOST_PERIODS) {
    const end = endOf(date, groupBy);
    periods.push(
      known.get(date) ?? {
        date,
        periodEnd: end > to ? to : end,
        successfulVisits: 0,
      },
    );
    date = move(date, groupBy, 1);
  }
  return periods;
}

/** "3 visits" in the reader's language. Arabic has its own word for one, two, a few and many. */
export function visitsText(
  value: number,
  isArabic: boolean,
  locale: string,
): string {
  const count = formatNumber(value, locale);
  if (!isArabic) return `${count} ${value === 1 ? "visit" : "visits"}`;
  switch (new Intl.PluralRules("ar").select(value)) {
    case "zero":
      return "لا زيارات";
    case "one":
      return "زيارة واحدة";
    case "two":
      return "زيارتان";
    case "few":
      return `${count} زيارات`;
    default:
      return `${count} زيارة`;
  }
}
