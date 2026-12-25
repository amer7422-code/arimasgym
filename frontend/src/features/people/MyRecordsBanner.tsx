import { useAuth } from "../../auth/AuthProvider";
import { useMyRecords } from "./myRecordsStore";

// HR-PEOPLE-09: one line under the app's top bar while something of this person's own waits: an announcement they must
// read, a warning they have not confirmed, or training past its date. It goes away once they deal with it.
export default function MyRecordsBanner({ isArabic }: { isArabic: boolean }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const waiting = useMyRecords(auth.user?.id ?? null)?.waiting;
  if (!waiting) return null;
  const { announcements, warnings, training } = waiting;
  const parts = [
    announcements > 0 &&
      (announcements === 1
        ? p("إعلان تلزم قراءته", "an announcement to read")
        : p(
            `${announcements} إعلانات تلزم قراءتها`,
            `${announcements} announcements to read`,
          )),
    warnings > 0 &&
      (warnings === 1
        ? p("إنذار ينتظر اطلاعك", "a warning to confirm")
        : p(
            `${warnings} إنذارات تنتظر اطلاعك`,
            `${warnings} warnings to confirm`,
          )),
    training > 0 &&
      (training === 1
        ? p("تدريب تأخر موعده", "training past its date")
        : p(
            `${training} دورات تأخر موعدها`,
            `${training} courses past their date`,
          )),
  ].filter(Boolean);
  if (parts.length === 0) return null;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-7"
      role="status"
    >
      <p className="font-semibold">
        {p("لديك ", "You have ")}
        {parts.join(p("، و", ", "))}.
      </p>
      <a className="secondary-button" href="#/hr/attendance/me">
        {p("عرض", "Show")}
      </a>
    </div>
  );
}
