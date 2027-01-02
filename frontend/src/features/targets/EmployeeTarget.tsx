import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { goToSalesTeam } from "../salesTeam/salesTeamLinks";
import TargetHistoryChart from "./TargetHistoryChart";
import { goToTargets } from "./targetsShared";

// TARGETS-01: a seller's months in their employee file, at the branch in view, for whoever sees everybody's targets.
export default function EmployeeTarget({
  userId,
  isArabic,
}: {
  userId: string | null;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { branchId, hasPermission } = useAuth();
  const layout = useScreenLayout("targets");
  const allowed =
    (hasPermission("target.read") || hasPermission("target.manage")) &&
    isShown(layout, "columns", "employeeFile");
  if (!allowed || !branchId || !userId) return null;
  return (
    <section
      aria-label={p("أهداف المبيعات", "Sales targets")}
      className="mt-5 space-y-3 border-t border-slate-100 pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">
          {p("المبيعات والأهداف في هذا الفرع", "Sales and targets at this branch")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {hasPermission("sales.team.read") && (
            <Button onClick={goToSalesTeam} size="sm" variant="secondary">
              {p("فريق المبيعات", "Sales team")}
            </Button>
          )}
          <Button onClick={goToTargets} size="sm" variant="secondary">
            {p("أهداف المبيعات", "Sales targets")}
          </Button>
        </div>
      </div>
      <TargetHistoryChart
        branchId={branchId}
        empty={p(
          "لا مبيعات في آخر ستة أشهر.",
          "No sales in the last six months.",
        )}
        isArabic={isArabic}
        sellerId={userId}
      />
    </section>
  );
}
