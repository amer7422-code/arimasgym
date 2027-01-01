import { Button, TextField } from "../../shared/ui/Controls";

// FOLLOW-UP-01: the period that the log and the two reports read, with the three that are asked for most.

export type Period = { from: string; to: string };
type Props = {
  isArabic: boolean;
  value: Period;
  onChange: (period: Period) => void;
};

const iso = (date: Date) => date.toLocaleDateString("en-CA");
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return iso(date);
};
export const thisMonth = (): Period => {
  const today = iso(new Date());
  return { from: `${today.slice(0, 7)}-01`, to: today };
};
export const isWhole = ({ from, to }: Period): boolean =>
  Boolean(from && to) && from <= to;

export default function PeriodFields({ isArabic, value, onChange }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const today = iso(new Date());
  const ready: { key: string; label: string; period: Period }[] = [
    {
      key: "today",
      label: p("اليوم", "Today"),
      period: { from: today, to: today },
    },
    {
      key: "week",
      label: p("آخر 7 أيام", "Last 7 days"),
      period: { from: daysAgo(6), to: today },
    },
    { key: "month", label: p("هذا الشهر", "This month"), period: thisMonth() },
  ];
  return (
    <div className="flex flex-wrap items-end gap-3">
      <TextField
        label={p("من تاريخ", "From")}
        max={value.to || undefined}
        onChange={(event) => onChange({ ...value, from: event.target.value })}
        type="date"
        value={value.from}
      />
      <TextField
        label={p("إلى تاريخ", "To")}
        min={value.from || undefined}
        onChange={(event) => onChange({ ...value, to: event.target.value })}
        type="date"
        value={value.to}
      />
      <div className="flex flex-wrap gap-2">
        {ready.map(({ key, label, period }) => {
          const chosen = period.from === value.from && period.to === value.to;
          return (
            <Button
              aria-pressed={chosen}
              key={key}
              onClick={() => onChange(period)}
              size="sm"
              variant={chosen ? "primary" : "secondary"}
            >
              {label}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
