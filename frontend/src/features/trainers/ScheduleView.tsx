import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { formatDate } from "../../shared/formatters";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { BackChevron, ForwardChevron } from "../../shared/ui/DirectionIcons";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { DateTile } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import {
  addDaysIso,
  daysFrom,
  isoDay,
  query,
  weekdayName,
  weekdayOfIso,
} from "../hr/hrShared";
import PlanSessionModal, { type PlanTarget } from "./PlanSessionModal";
import SessionCard from "./SessionCard";
import type { ScheduleAnswer } from "./trainerFile";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: seven days of the trainers' schedule: the planned sessions, the service bookings given to a trainer, the
// shifts and the days on leave. One trainer's file shows that trainer only, and a trainer's own page shows theirs.

const DAYS = 7;
type Props = {
  branchId: string;
  /** One trainer's schedule; left out, every trainer of the branch with a list to narrow it. */
  trainerId?: string;
  layout: ScreenLayout;
  isArabic: boolean;
};

export default function ScheduleView({
  branchId,
  trainerId,
  layout,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const auth = useAuth();
  const [from, setFrom] = useState(() => isoDay(new Date()));
  const [only, setOnly] = useState("");
  const [planning, setPlanning] = useState<PlanTarget | null>(null);
  const to = addDaysIso(from, DAYS - 1);
  const wanted = trainerId ?? (only || undefined);
  const part = useTrainerPart<ScheduleAnswer>(
    `/trainers/schedule${query({ branchId, from, to, trainerId: wanted })}`,
    isArabic,
  );
  // The list of trainers stays while one of them is being read.
  const [known, setKnown] = useState<ScheduleAnswer["trainers"]>([]);
  const data = part.data;
  if (data && !wanted && data.trainers !== known) setKnown(data.trainers);

  const self = auth.user?.id;
  const everybody = wanted ? (data?.trainers ?? []) : known;
  const planFor = (data?.trainers ?? []).filter(
    (trainer) =>
      data?.can.planAll || (data?.can.planOwn && trainer.id === self),
  );
  const mayPlan = planFor.length > 0 && isShown(layout, "buttons", "plan");
  const name = (id: string) =>
    data?.trainers.find((trainer) => trainer.id === id)?.name ?? "";
  const several = (data?.trainers.length ?? 0) > 1;
  // Somebody who cannot open the trainers page reads their own members from their own page.
  const own = !(
    auth.hasPermission("subscription.edit") && auth.hasPermission("member.read")
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            aria-label={p("الأسبوع السابق", "Previous week")}
            className="icon-button"
            onClick={() => setFrom(addDaysIso(from, -DAYS))}
            type="button"
          >
            <BackChevron />
          </button>
          <p
            aria-live="polite"
            className="min-w-40 text-center text-sm font-bold"
          >
            {formatDate(from, locale, { day: "numeric", month: "long" })} –{" "}
            {formatDate(to, locale, { day: "numeric", month: "long" })}
          </p>
          <button
            aria-label={p("الأسبوع التالي", "Next week")}
            className="icon-button"
            onClick={() => setFrom(addDaysIso(from, DAYS))}
            type="button"
          >
            <ForwardChevron />
          </button>
          <Button
            disabled={from === (data?.today ?? isoDay(new Date()))}
            onClick={() => setFrom(data?.today ?? isoDay(new Date()))}
            size="sm"
            variant="secondary"
          >
            {p("اليوم", "Today")}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {!trainerId && known.length > 1 && (
            <SelectField
              label={p("المدرب", "Trainer")}
              onChange={(event) => setOnly(event.target.value)}
              value={only}
            >
              <option value="">{p("كل المدربين", "Every trainer")}</option>
              {known.map((trainer) => (
                <option key={trainer.id} value={trainer.id}>
                  {trainer.name}
                </option>
              ))}
            </SelectField>
          )}
          {mayPlan && (
            <Button
              onClick={() =>
                setPlanning({
                  kind: "new",
                  trainerId: planFor.length === 1 ? planFor[0]!.id : undefined,
                })
              }
            >
              {p("حجز جلسة", "Plan a session")}
            </Button>
          )}
        </div>
      </div>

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
      {!data && part.loading && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {data && (
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {daysFrom(from, DAYS).map((day) => {
            const sessions = data.appointments.filter(
              (row) => row.date === day,
            );
            const bookings = data.bookings.filter((row) => row.date === day);
            const shifts = data.shifts.filter((row) => row.date === day);
            const away = data.away.filter(
              (row) => row.from <= day && day <= row.to,
            );
            const items = [
              ...sessions.map((row) => ({
                key: row.id,
                start: row.start,
                node: (
                  <SessionCard
                    isArabic={isArabic}
                    layout={layout}
                    onChanged={part.reload}
                    onPlan={setPlanning}
                    row={row}
                    showTrainer={several}
                  />
                ),
              })),
              ...bookings.map((row) => ({
                key: row.id,
                start: row.start,
                node: (
                  <div className="rounded-xl bg-slate-50 p-3 text-sm">
                    <p className="font-bold tabular-nums">
                      <bdi dir="ltr">
                        {row.start} – {row.end}
                      </bdi>
                    </p>
                    <p>
                      {row.service}
                      {row.person && ` · ${row.person}`}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p("حجز خدمة", "Service booking")}
                      {several && ` · ${name(row.trainerId)}`}
                    </p>
                  </div>
                ),
              })),
            ].sort((a, b) => a.start.localeCompare(b.start));
            return (
              <li key={day}>
                <Panel className="h-full space-y-3">
                  <h3 className="flex items-center gap-3">
                    <DateTile date={day} locale={locale} />
                    <span>
                      <span className="block font-black">
                        {weekdayName(weekdayOfIso(day), isArabic)}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {formatDate(day, locale)}
                      </span>
                    </span>
                    {day === data.today && (
                      <StatusBadge icon={null} tone="info">
                        {p("اليوم", "Today")}
                      </StatusBadge>
                    )}
                  </h3>
                  {(shifts.length > 0 || away.length > 0) && (
                    <ul className="flex flex-wrap gap-2 text-xs">
                      {shifts.map((row, index) => (
                        <li
                          className="rounded-full border border-slate-200 px-2.5 py-1"
                          key={`${row.trainerId}-${index}`}
                        >
                          {several && `${name(row.trainerId)}: `}
                          {row.name}{" "}
                          <bdi dir="ltr">
                            {row.start}–{row.end}
                          </bdi>
                        </li>
                      ))}
                      {away.map((row) => (
                        <li key={row.trainerId}>
                          <StatusBadge tone="warning">
                            {several
                              ? p(
                                  `${name(row.trainerId)}: إجازة`,
                                  `${name(row.trainerId)}: on leave`,
                                )
                              : p("إجازة", "On leave")}
                          </StatusBadge>
                        </li>
                      ))}
                    </ul>
                  )}
                  {items.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {p("لا جلسات", "No sessions")}
                    </p>
                  ) : (
                    <ul className="grid gap-2">
                      {items.map((item) => (
                        <li key={item.key}>{item.node}</li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </li>
            );
          })}
        </ol>
      )}

      {planning && (
        <PlanSessionModal
          branchId={branchId}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setPlanning(null)}
          onSaved={() => {
            setPlanning(null);
            notify(p("حُفظ الجدول.", "The schedule is saved."), {
              tone: "success",
            });
            part.reload();
          }}
          own={own}
          target={planning}
          trainers={planFor.length > 0 ? planFor : everybody}
        />
      )}
    </div>
  );
}
