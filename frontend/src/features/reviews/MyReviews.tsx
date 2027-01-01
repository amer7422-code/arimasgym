import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { branchWords, monthText, say } from "../targets/targetsShared";
import {
  goToReviews,
  outOfText,
  reviewError,
  stateWords,
  type MyReview,
  type MyReviews as Answer,
} from "./reviewsShared";
import ReviewWindow from "./ReviewWindow";

/** How many "My attendance" shows. The page has them all. */
const LATEST = 3;

// REVIEWS-01: one's own shared reviews, newest first: the whole list on the reviews page, the latest on "My attendance",
// where nothing is drawn until there is one.
export default function MyReviews({
  isArabic,
  compact = false,
}: {
  isArabic: boolean;
  compact?: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { hasPermission } = useAuth();
  const layout = useScreenLayout("reviews");
  const allowed =
    hasPermission("hr.reviews.own") &&
    (!compact || isShown(layout, "columns", "myRecords"));
  const [data, setData] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<MyReview | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<Answer>("/hr/reviews/mine"));
      setError(null);
    } catch (reason) {
      setError(
        reviewError(
          reason,
          isArabic,
          isArabic ? "تعذر تحميل تقييماتك." : "Could not load your reviews.",
        ),
      );
    }
  }, [isArabic]);
  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (!allowed) return null;
  const all = data?.reviews ?? [];
  // The other parts of "My attendance" still work: no alert there for what may be nothing at all.
  if (compact && all.length === 0) return null;
  const shown = compact ? all.slice(0, LATEST) : all;
  const title = p("تقييماتي", "My reviews");

  return (
    <section
      aria-label={title}
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-extrabold">{title}</h2>
        {compact && all.length > LATEST && (
          <Button onClick={goToReviews} size="sm" variant="secondary">
            {p("كل تقييماتي", "All my reviews")}
          </Button>
        )}
      </div>
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}
      {!data ? (
        !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={2} />
        )
      ) : shown.length === 0 ? (
        <EmptyState
          description={p(
            "يظهر التقييم هنا بعد أن تشاركه الإدارة معك.",
            "A review shows here once the management shares it with you.",
          )}
          icon={<AppIcon name="reviews" variant="tile" />}
          title={p("لا تقييمات بعد", "No reviews yet")}
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((one) => {
            const state = one.readAt ? "READ" : "SHARED";
            const words = stateWords(state, true);
            const month = monthText(one.month, isArabic);
            return (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={one.id}
              >
                <span className="min-w-0">
                  <span className="block font-bold">{month}</span>
                  <span className="text-xs text-slate-500">
                    {branchWords(one.branchName, isArabic)}
                    {one.average !== null &&
                      ` · ${outOfText(one.average, isArabic)}`}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge status={state} tone={words.tone}>
                    {say(words, isArabic)}
                  </StatusBadge>
                  <Button
                    aria-label={p(
                      `فتح تقييم ${month}`,
                      `Open the review for ${month}`,
                    )}
                    onClick={() => setOpen(one)}
                    size="sm"
                    variant="secondary"
                  >
                    {p("فتح", "Open")}
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <ReviewWindow
          isArabic={isArabic}
          key={open.id}
          layout={layout}
          onChanged={() => void load()}
          onClose={() => setOpen(null)}
          target={{ kind: "mine", id: open.id, month: open.month }}
        />
      )}
    </section>
  );
}
