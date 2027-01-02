import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { monthText } from "../targets/targetsShared";
import BadgeMarks from "./BadgeMarks";
import PointsHistoryChart, { usePointsHistory } from "./PointsHistoryChart";
import { goToStaffPoints } from "./staffPointsLinks";
import { pointsText } from "./staffPointsShared";

// POINTS-01: somebody's points at the branch in view, in their employee file, or one's own on "My attendance" when nobody is
// named. Nothing is drawn while the points are off.
export default function PointsCard({
  employeeProfileId,
  isArabic,
}: {
  employeeProfileId?: string;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { branchId, hasPermission } = useAuth();
  const layout = useScreenLayout("staffPoints");
  const own = employeeProfileId === undefined;
  const allowed =
    hasPermission(own ? "hr.points.own" : "hr.points.read") &&
    isShown(layout, "columns", own ? "myRecords" : "employeeFile");
  const history = usePointsHistory(
    allowed ? branchId : null,
    employeeProfileId,
  );
  const latest = history?.months.at(-1);
  if (!latest?.active) return null;
  // A month's own badges are decided once it is over, so the month before shows with them.
  const before = history?.months.at(-2);
  const title = own
    ? p("نقاطي وشاراتي", "My points and badges")
    : p("النقاط والشارات في هذا الفرع", "Points and badges at this branch");
  return (
    <section
      aria-label={title}
      className={
        own
          ? "space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm"
          : "mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        <Button onClick={goToStaffPoints} size="sm" variant="secondary">
          {p("صفحة النقاط", "Points page")}
        </Button>
      </div>
      {[latest, before].map(
        (one) =>
          one?.active && (
            <div className="space-y-1.5" key={one.month}>
              <p>
                <span className="text-slate-500">
                  {monthText(one.month, isArabic)}
                  {p("، ", ", ")}
                </span>
                <span className="font-bold">
                  {pointsText(one.total, isArabic)}
                </span>
              </p>
              {isShown(layout, "columns", "badges") &&
                one.badges.length > 0 && (
                  <BadgeMarks badges={one.badges} isArabic={isArabic} />
                )}
            </div>
          ),
      )}
      {isShown(layout, "columns", "history") && (
        <PointsHistoryChart history={history} isArabic={isArabic} />
      )}
    </section>
  );
}
