import { useState } from "react";
import type { ScreenLayout } from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { CheckCircle2 } from "../../shared/ui/solidGlyphs";
import { query } from "../hr/hrShared";
import PlanSessionModal, { type PlanTarget } from "./PlanSessionModal";
import SessionCard from "./SessionCard";
import type { MissedAnswer } from "./trainerFile";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: the sessions members missed in a period. Those with no other time yet come first.
type Props = {
  branchId: string;
  from: string;
  to: string;
  trainers: { id: string; name: string }[];
  layout: ScreenLayout;
  isArabic: boolean;
};

export default function MissedSessionsView({
  branchId,
  from,
  to,
  trainers,
  layout,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [planning, setPlanning] = useState<PlanTarget | null>(null);
  const part = useTrainerPart<MissedAnswer>(
    from && to && from <= to
      ? `/trainers/missed${query({ branchId, from, to })}`
      : null,
    isArabic,
  );
  const rows = [...(part.data?.rows ?? [])].sort(
    (a, b) => Number(a.madeUp) - Number(b.madeUp),
  );

  return (
    <div className="space-y-4">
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
      {part.data && rows.length === 0 && (
        <EmptyState
          description={p(
            "تظهر هنا كل جلسة سُجّل أن العضو لم يحضرها.",
            "A session marked as missed shows here.",
          )}
          icon={<CheckCircle2 className="h-6 w-6" />}
          title={p(
            "لا جلسات فائتة في هذه الفترة",
            "No missed sessions in this period",
          )}
        />
      )}
      {part.data && rows.length > 0 && (
        <>
          <p className="text-sm">
            <strong className="tabular-nums">{part.data.waiting}</strong>{" "}
            {p(
              `من ${rows.length} بلا موعد بديل.`,
              `of ${rows.length} have no other time yet.`,
            )}
          </p>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => (
              <li key={row.id}>
                <SessionCard
                  isArabic={isArabic}
                  layout={layout}
                  onChanged={part.reload}
                  onPlan={setPlanning}
                  row={row}
                  showDate
                  showTrainer
                />
              </li>
            ))}
          </ul>
        </>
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
          trainers={trainers}
        />
      )}
    </div>
  );
}
