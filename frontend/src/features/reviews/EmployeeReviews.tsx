import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { monthText } from "../targets/targetsShared";
import ReviewHistoryChart, { useReviewHistory } from "./ReviewHistoryChart";
import { goToReviews, outOfText } from "./reviewsShared";

// REVIEWS-01: an employee's reviews of the last six months in their file, at the branch in view, for whoever reads the
// team's reviews. Nothing is drawn while there is none.
export default function EmployeeReviews({
  employeeProfileId,
  isArabic,
}: {
  employeeProfileId: string;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { branchId, hasPermission } = useAuth();
  const layout = useScreenLayout("reviews");
  const allowed =
    (hasPermission("hr.reviews.read") || hasPermission("hr.reviews.write")) &&
    isShown(layout, "columns", "employeeFile");
  const history = useReviewHistory(
    allowed ? branchId : null,
    allowed ? employeeProfileId : null,
  );
  const scored = history?.months.filter((one) => one.average !== null) ?? [];
  const latest = scored.at(-1);
  if (!latest || latest.average === null) return null;
  const title = p(
    "تقييمات الشهر في هذا الفرع",
    "Monthly reviews at this branch",
  );
  return (
    <section
      aria-label={title}
      className="mt-5 space-y-3 border-t border-slate-100 pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        <Button onClick={goToReviews} size="sm" variant="secondary">
          {p("تقييمات الفريق", "Team reviews")}
        </Button>
      </div>
      <p className="text-sm text-slate-500">
        {p("آخر تقييم: ", "Latest: ")}
        {monthText(latest.month, isArabic)}
        {p("، ", ", ")}
        {outOfText(latest.average, isArabic)}
      </p>
      <ReviewHistoryChart history={history} isArabic={isArabic} />
    </section>
  );
}
