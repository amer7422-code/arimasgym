import { useState } from "react";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  Panel,
} from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";
import PlanSessionModal, { type PlanTarget } from "./PlanSessionModal";
import SessionCard from "./SessionCard";
import type { TodayAnswer } from "./trainerFile";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: each trainer's day at the branch: who came in, who has a planned session and whether a session was
// recorded. Trainers with nobody today stay in one line at the end.
type Props = { branchId: string; layout: ScreenLayout; isArabic: boolean };

export default function TrainersTodayView({
  branchId,
  layout,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [planning, setPlanning] = useState<PlanTarget | null>(null);
  const part = useTrainerPart<TodayAnswer>(
    `/trainers/today${query({ branchId })}`,
    isArabic,
  );
  const busy = part.data?.trainers.filter((row) => row.rows.length > 0) ?? [];
  const quiet =
    part.data?.trainers.filter((row) => row.rows.length === 0) ?? [];

  if (part.error)
    return (
      <InlineAlert
        action={
          <Button onClick={part.reload} size="sm" variant="secondary">
            {p("إعادة المحاولة", "Try again")}
          </Button>
        }
        message={part.error}
      />
    );
  if (!part.data) return <LoadingState label={p("جارٍ التحميل…", "Loading…")} />;
  return (
    <div className="space-y-4">
      {busy.length === 0 && (
        <EmptyState
          description={p(
            "يظهر العضو هنا حين يُسجَّل حضوره أو تكون له جلسة اليوم.",
            "A member shows here once they check in or have a session today.",
          )}
          icon={<AppIcon name="trainerWorkspace" variant="tile" />}
          title={p(
            "لا أعضاء مع المدربين بعد اليوم",
            "Nobody with a trainer yet today",
          )}
        />
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
        {busy.map((trainer) => (
          <li key={trainer.id}>
            <Panel className="h-full space-y-3">
              <h3 className="flex flex-wrap items-center gap-2">
                <span className="person-name">
                  <Monogram id={trainer.id} name={trainer.name} />
                  <span className="font-black">{trainer.name}</span>
                </span>
                {trainer.away && (
                  <StatusBadge tone="warning">
                    {p("في إجازة اليوم", "On leave today")}
                  </StatusBadge>
                )}
                <span className="text-sm text-slate-500">
                  {p(
                    `${trainer.rows.length} اليوم`,
                    `${trainer.rows.length} today`,
                  )}
                </span>
              </h3>
              <ul className="grid gap-2">
                {trainer.rows.map((row) => (
                  <li
                    className="space-y-2 rounded-xl bg-slate-50 p-3"
                    key={row.subscriptionId}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a
                        className="font-bold text-indigo-700 underline"
                        href={`#/members/${encodeURIComponent(row.member.id)}`}
                      >
                        {row.member.fullName}
                      </a>
                      {row.cameAt ? (
                        <StatusBadge status="ACTIVE" tone="success">
                          {p("حضر", "Came")} <bdi dir="ltr">{row.cameAt}</bdi>
                        </StatusBadge>
                      ) : (
                        <StatusBadge status="UPCOMING" tone="neutral">
                          {p("لم يحضر بعد", "Not here yet")}
                        </StatusBadge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {row.plan}
                      {row.sessionsLeft !== null &&
                        p(
                          ` · متبقٍ ${row.sessionsLeft}`,
                          ` · ${row.sessionsLeft} left`,
                        )}
                      {row.sessionsToday > 0 &&
                        p(
                          ` · سُجّلت اليوم ${row.sessionsToday}`,
                          ` · ${row.sessionsToday} recorded today`,
                        )}
                    </p>
                    {row.appointments.map((appointment) => (
                      <SessionCard
                        isArabic={isArabic}
                        key={appointment.id}
                        layout={layout}
                        onChanged={part.reload}
                        onPlan={setPlanning}
                        row={appointment}
                      />
                    ))}
                  </li>
                ))}
              </ul>
            </Panel>
          </li>
        ))}
      </ul>
      {quiet.length > 0 && (
        <p className="text-sm text-slate-500">
          {p("بلا أعضاء اليوم:", "With nobody today:")}{" "}
          {quiet
            .map((row) =>
              row.away ? `${row.name} ${p("(إجازة)", "(on leave)")}` : row.name,
            )
            .join(isArabic ? "، " : ", ")}
        </p>
      )}
      {planning && (
        <PlanSessionModal
          branchId={branchId}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setPlanning(null)}
          onSaved={() => {
            setPlanning(null);
            part.reload();
          }}
          own={false}
          target={planning}
          trainers={part.data.trainers}
        />
      )}
    </div>
  );
}
