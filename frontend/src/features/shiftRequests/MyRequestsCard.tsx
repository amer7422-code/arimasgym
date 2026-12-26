import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import { REQUESTS_ROUTE } from "./shiftRequestsShared";

// SHIFT-SWAP-01: on "My attendance", the way to a swap or a permit. Whoever may not ask does not see it.
export default function MyRequestsCard({ isArabic }: { isArabic: boolean }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("shiftRequests");
  if (
    !auth.hasPermission("hr.requests.create") ||
    !isShown(layout, "columns", "myAttendance")
  )
    return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className="flex items-center gap-3">
        <AppIcon
          className="grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="shiftRequests"
          variant="badge"
        />
        <span>
          <span className="block font-extrabold">
            {p("تبديل وردية أو إذن", "Swap a shift or ask for a permit")}
          </span>
          <span className="block text-sm text-slate-500">
            {p(
              "اطلبه من وردياتك القادمة وتابع الموافقة.",
              "Ask from your coming shifts and follow the approval.",
            )}
          </span>
        </span>
      </span>
      <Button
        onClick={() => {
          window.location.hash = REQUESTS_ROUTE;
        }}
        variant="secondary"
      >
        {p("فتح طلبات الورديات", "Open shift requests")}
      </Button>
    </section>
  );
}
