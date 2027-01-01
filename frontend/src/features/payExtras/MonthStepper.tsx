import { Button } from "../../shared/ui/Controls";
import { BackChevron, ForwardChevron } from "../../shared/ui/DirectionIcons";
import { monthText, shiftMonth } from "../targets/targetsShared";

// PAY-EXTRAS-01: one month back or forward, up to the month that is running, or to a later one where a page has any.

const MONTHS_BACK = 24;

type Props = {
  isArabic: boolean;
  /** The month shown, once it is known. */
  month: string | undefined;
  /** The running month of the branch, once it is known. */
  thisMonth: string | undefined;
  /** The last month that can be opened; the running one when left out. */
  last?: string;
  /** Null for the running month. */
  onChange: (month: string | null) => void;
};

export default function MonthStepper({
  isArabic,
  month,
  thisMonth,
  last = thisMonth,
  onChange,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const first = thisMonth && shiftMonth(thisMonth, -MONTHS_BACK);
  const go = (by: number) => {
    if (!month) return;
    const next = shiftMonth(month, by);
    onChange(next === thisMonth ? null : next);
  };
  return (
    <div
      aria-label={p("الشهر", "Month")}
      className="flex items-center gap-2"
      role="group"
    >
      <button
        aria-label={p("الشهر السابق", "Month before")}
        className="icon-button"
        disabled={!month || !first || month <= first}
        onClick={() => go(-1)}
        type="button"
      >
        <BackChevron />
      </button>
      <span aria-live="polite" className="min-w-32 text-center font-bold">
        {month ? monthText(month, isArabic) : "—"}
      </span>
      <button
        aria-label={p("الشهر التالي", "Month after")}
        className="icon-button"
        disabled={!month || !last || month >= last}
        onClick={() => go(1)}
        type="button"
      >
        <ForwardChevron />
      </button>
      {thisMonth && month !== thisMonth && (
        <Button onClick={() => onChange(null)} size="sm" variant="tertiary">
          {p("هذا الشهر", "This month")}
        </Button>
      )}
    </div>
  );
}
