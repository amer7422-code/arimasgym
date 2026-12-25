import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import {
  CATEGORIES,
  FEEDBACK_READERS,
  KINDS,
  STATUSES,
  feedbackError,
  goToFeedback,
  momentText,
  say,
  type MemberFeedback,
} from "./feedbackShared";

// CARE-01: the member's complaints and suggestions in their file, with a button to record one. Each reader sees here only
// what they would see on the page itself.
type Props = { memberId: string; memberName: string; isArabic: boolean };
const FIRST = 3;

export default function MemberFeedbackPanel({
  memberId,
  memberName,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("feedback");
  const allowed =
    FEEDBACK_READERS.some((code) => auth.hasPermission(code)) &&
    isShown(layout, "columns", "memberFile");
  const [mine, setMine] = useState<MemberFeedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    apiRequest<MemberFeedback>(
      `/members/${encodeURIComponent(memberId)}/feedback`,
    )
      .then((answer) => {
        if (active) setMine(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            feedbackError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل شكاوى العضو ومقترحاته."
                : "Could not load the member's complaints and suggestions.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [allowed, memberId, isArabic]);

  if (!allowed) return null;
  if (error)
    return (
      <p className="text-sm text-rose-700" role="alert">
        {error}
      </p>
    );
  if (!mine) return null;
  const canRecord =
    mine.canCreate && isShown(layout, "buttons", "recordFromMember");
  if (mine.items.length === 0 && !canRecord) return null;
  const rows = all ? mine.items : mine.items.slice(0, FIRST);

  return (
    <section
      aria-label={p("الشكاوى والمقترحات", "Complaints and suggestions")}
      className="space-y-3 border-t border-slate-100 pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-800">
          {p("الشكاوى والمقترحات", "Complaints and suggestions")}
        </p>
        {canRecord && (
          <Button
            onClick={() =>
              goToFeedback({ member: { id: memberId, fullName: memberName } })
            }
            size="sm"
            variant="secondary"
          >
            {p("تسجيل شكوى أو مقترح", "Record one")}
          </Button>
        )}
      </div>
      {mine.items.length === 0 ? (
        <p className="text-sm text-slate-500">
          {p("لا شكاوى ولا مقترحات.", "No complaints or suggestions.")}
        </p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <button
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl p-2 text-start text-sm hover:bg-slate-50"
                onClick={() => goToFeedback({ open: row.id })}
                type="button"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-indigo-700">
                    {say(KINDS[row.kind], isArabic)} #{row.feedbackNo} ·{" "}
                    {say(CATEGORIES[row.category], isArabic)}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {momentText(row.createdAt, isArabic)}
                  </span>
                </span>
                <StatusBadge
                  status={row.status}
                  tone={STATUSES[row.status].tone}
                >
                  {say(STATUSES[row.status], isArabic)}
                </StatusBadge>
              </button>
            </li>
          ))}
        </ul>
      )}
      {mine.items.length > FIRST && (
        <Button
          aria-expanded={all}
          onClick={() => setAll((open) => !open)}
          size="sm"
          variant="tertiary"
        >
          {all
            ? p("عرض الأحدث فقط", "Show only the latest")
            : p(
                `عرض الكل (${mine.items.length})`,
                `Show all (${mine.items.length})`,
              )}
        </Button>
      )}
    </section>
  );
}
