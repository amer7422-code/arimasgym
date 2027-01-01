import { useState } from "react";
import { latinDigitLocale } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField } from "../../shared/ui/Controls";
import { hourText } from "../../shared/ui/HourSelect";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { orderedWeekdays, query, weekdayName } from "../hr/hrShared";
import { heatLevel, hourRange, type HoursAnswer } from "./trainerFile";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: which hours of the week the trainers are busiest in, as a table of numbers. The colour only helps the
// eye: every cell says its number, so it reads the same in grey and aloud.
const SATURDAY = 6;
type Props = {
  branchId: string;
  from: string;
  to: string;
  trainers: { id: string; name: string }[];
  isArabic: boolean;
};

export default function TrainersHoursView({
  branchId,
  from,
  to,
  trainers,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [trainerId, setTrainerId] = useState("");
  const part = useTrainerPart<HoursAnswer>(
    from && to && from <= to
      ? `/trainers/hours${query({ branchId, from, to, trainerId: trainerId || undefined })}`
      : null,
    isArabic,
  );
  const cells = part.data?.cells ?? [];
  const hours = hourRange(cells);
  const most = Math.max(0, ...cells.map((cell) => cell.count));
  const countOf = (weekday: number, hour: number) =>
    cells.find((cell) => cell.weekday === weekday && cell.hour === hour)
      ?.count ?? 0;
  const top = cells.find((cell) => cell.count === most);
  const short = (hour: number) =>
    new Intl.DateTimeFormat(latinDigitLocale(locale), {
      hour: "numeric",
    }).format(new Date(2000, 0, 1, hour));

  return (
    <div className="space-y-4">
      {trainers.length > 1 && (
        <SelectField
          className="max-w-xs"
          label={p("المدرب", "Trainer")}
          onChange={(event) => setTrainerId(event.target.value)}
          value={trainerId}
        >
          <option value="">{p("كل المدربين", "Every trainer")}</option>
          {trainers.map((trainer) => (
            <option key={trainer.id} value={trainer.id}>
              {trainer.name}
            </option>
          ))}
        </SelectField>
      )}
      {part.error && (
        <InlineAlert
          action={
            <Button onClick={part.reload} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={part.error}
        />
      )}
      {!part.data && part.loading && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {part.data && part.data.total === 0 && (
        <EmptyState
          description={p("اختر فترة أطول.", "Choose a longer period.")}
          icon={<AppIcon name="trainerWorkspace" variant="tile" />}
          title={p("لا جلسات في هذه الفترة", "No sessions in this period")}
        />
      )}
      {part.data && top && (
        <Panel className="space-y-3">
          <p className="text-sm">
            {p(
              `الأكثر ازدحاماً: ${weekdayName(top.weekday, true)} ${hourText(top.hour, locale)}، وفيه ${top.count} من ${part.data.total} جلسة.`,
              `Busiest: ${weekdayName(top.weekday, false)} at ${hourText(top.hour, locale)}, with ${top.count} of ${part.data.total} sessions.`,
            )}
          </p>
          <div className="overflow-x-auto">
            <table className="heat-table w-full text-center text-xs tabular-nums">
              <caption className="sr-only">
                {p(
                  "عدد جلسات المدربين لكل ساعة في أيام الأسبوع",
                  "Trainers' sessions in each hour of the week",
                )}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{p("اليوم", "Day")}</th>
                  {hours.map((hour) => (
                    <th key={hour} scope="col">
                      {short(hour)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orderedWeekdays(SATURDAY).map((weekday) => (
                  <tr key={weekday}>
                    <th scope="row">{weekdayName(weekday, isArabic)}</th>
                    {hours.map((hour) => {
                      const count = countOf(weekday, hour);
                      return (
                        <td data-heat={heatLevel(count, most)} key={hour}>
                          {count}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            {p(
              "تشمل الجلسات المحجوزة والتي تمت وحجوزات الخدمات عند المدربين، بلا الملغاة والفائتة.",
              "Planned and completed sessions and the trainers' service bookings, without the cancelled and missed ones.",
            )}
          </p>
        </Panel>
      )}
    </div>
  );
}
