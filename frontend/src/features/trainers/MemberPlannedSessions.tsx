import { useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { InlineAlert } from "../../shared/ui/Primitives";
import { query } from "../hr/hrShared";
import PlanSessionModal, { type PlanTarget } from "./PlanSessionModal";
import SessionCard from "./SessionCard";
import type { Appointment } from "./trainerFile";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: in the member's file: their sessions still to come and the missed ones with no other time yet. Booking
// starts from the subscription that carries the sessions. Hidden from Settings > Customise the trainers page.
type Props = {
  memberId: string;
  memberName: string;
  branchId: string;
  /** The member's subscription a session can be planned on, with its trainer; null when there is none. */
  plannable: {
    subscriptionId: string;
    trainerId: string;
    trainerName: string;
  } | null;
  isArabic: boolean;
  /** Changes when something else in the file recorded or took back a session. */
  turn: number;
  /** A session marked done here changes the balance shown beside it. */
  onChanged: () => void;
};

export default function MemberPlannedSessions({
  memberId,
  memberName,
  branchId,
  plannable,
  isArabic,
  turn,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("trainers");
  const shown = isShown(layout, "columns", "memberFile");
  const [planning, setPlanning] = useState<PlanTarget | null>(null);
  const part = useTrainerPart<Appointment[]>(
    shown
      ? `/trainers/appointments/member/${encodeURIComponent(memberId)}${query({ branchId })}`
      : null,
    isArabic,
  );
  const { reload } = part;
  const [seen, setSeen] = useState(turn);
  useEffect(() => {
    if (turn === seen) return;
    setSeen(turn);
    reload();
  }, [turn, seen, reload]);

  const mayPlan =
    plannable !== null &&
    isShown(layout, "buttons", "plan") &&
    (auth.hasPermission("trainer.schedule.manage") ||
      (plannable.trainerId === auth.user?.id &&
        auth.hasPermission("trainer.schedule.own")));
  const rows = part.data ?? [];
  if (!shown || (rows.length === 0 && !mayPlan && !part.error)) return null;
  const changed = () => {
    reload();
    onChanged();
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold">
          {p("المواعيد المحجوزة", "Planned sessions")}
        </h4>
        {mayPlan && (
          <Button
            onClick={() =>
              setPlanning({
                kind: "new",
                trainerId: plannable.trainerId,
                member: {
                  subscriptionId: plannable.subscriptionId,
                  name: memberName,
                },
              })
            }
            size="sm"
            variant="secondary"
          >
            {p("حجز جلسة", "Plan a session")}
          </Button>
        )}
      </div>
      {part.error && <InlineAlert message={part.error} />}
      {part.data && rows.length === 0 && (
        <p className="text-sm text-slate-500">
          {p("لا مواعيد محجوزة.", "Nothing planned.")}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          {rows.map((row) => (
            <li key={row.id}>
              <SessionCard
                isArabic={isArabic}
                layout={layout}
                onChanged={changed}
                onPlan={setPlanning}
                row={row}
                showDate
                showTrainer
              />
            </li>
          ))}
        </ul>
      )}
      {planning && (
        <PlanSessionModal
          branchId={branchId}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setPlanning(null)}
          onSaved={() => {
            setPlanning(null);
            changed();
          }}
          own={
            !(
              auth.hasPermission("subscription.edit") &&
              auth.hasPermission("member.read")
            )
          }
          target={planning}
          trainers={
            plannable
              ? [{ id: plannable.trainerId, name: plannable.trainerName }]
              : []
          }
        />
      )}
    </div>
  );
}
