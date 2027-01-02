import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { Panel } from "../../shared/ui/Primitives";
import TrainerTargetChart from "./TrainerTargetChart";
import { goToTrainerTargets } from "./trainerTargetsShared";

// TRN-TARGETS-01: six months of one trainer's targets under their monthly report, for that trainer and for whoever sees
// every trainer's target.
export default function TrainerTargetsInFile({
  branchId,
  trainerId,
  isArabic,
}: {
  branchId: string;
  trainerId: string;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { hasPermission, user } = useAuth();
  const layout = useScreenLayout("trainerTargets");
  const allowed =
    hasPermission("trainer.target.read") ||
    hasPermission("trainer.target.manage") ||
    (hasPermission("trainer.target.own") && user?.id === trainerId);
  if (!allowed || !isShown(layout, "columns", "trainerFile")) return null;
  return (
    <Panel>
      <section aria-label={p("أهداف المدرب", "Trainer's targets")}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black">
            {p("الأهداف في آخر ستة أشهر", "Targets over six months")}
          </h2>
          <Button onClick={goToTrainerTargets} size="sm" variant="secondary">
            {p("أهداف المدربين", "Trainers' targets")}
          </Button>
        </div>
        <TrainerTargetChart
          branchId={branchId}
          isArabic={isArabic}
          trainerId={trainerId}
        />
      </section>
    </Panel>
  );
}
