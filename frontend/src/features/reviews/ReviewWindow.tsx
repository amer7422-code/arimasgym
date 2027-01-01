import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { monthText } from "../targets/targetsShared";
import ReviewForm from "./ReviewForm";
import ReviewHistoryChart, { useReviewHistory } from "./ReviewHistoryChart";
import { reviewError, type ReviewDetail } from "./reviewsShared";
import ReviewView from "./ReviewView";

/** One's own shared review by its id, or anybody's by employee and month. */
export type ReviewTarget =
  | { kind: "mine"; id: string; month: string }
  | {
      kind: "one";
      branchId: string;
      month: string;
      employeeProfileId: string;
      name: string;
    };
type Props = {
  target: ReviewTarget;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  /** Something was saved, so the lists behind the window are old. */
  onChanged: () => void;
};

// REVIEWS-01: one review in a window. The server says what the reader may do with it: write it, take it back, or confirm
// that they read it.
export default function ReviewWindow({
  target,
  layout,
  isArabic,
  onClose,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const path =
    target.kind === "mine"
      ? `/hr/reviews/mine/${encodeURIComponent(target.id)}`
      : `/hr/reviews/one${query({
          branchId: target.branchId,
          month: target.month,
          employeeProfileId: target.employeeProfileId,
        })}`;
  const load = useCallback(
    async (isCurrent: () => boolean) => {
      setLoadError(null);
      try {
        const answer = await apiRequest<ReviewDetail>(path);
        if (isCurrent()) setDetail(answer);
      } catch (reason) {
        if (isCurrent())
          setLoadError(
            reviewError(
              reason,
              isArabic,
              isArabic ? "تعذر تحميل التقييم." : "Could not load the review.",
            ),
          );
      }
    },
    [path, isArabic],
  );
  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const showHistory = isShown(layout, "columns", "history");
  const history = useReviewHistory(
    showHistory && detail ? detail.branchId : null,
    showHistory && detail ? detail.employee.employeeProfileId : null,
  );

  async function run(work: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      setError(reviewError(reason, isArabic, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function reopen(id: string) {
    const sure = await askConfirm({
      title: p("إعادة التقييم إلى مسودة", "Take the review back"),
      message: p(
        "لن يراه الموظف حتى تشاركه من جديد.",
        "The employee does not see it until it is shared again.",
      ),
      confirmLabel: p("إعادة إلى مسودة", "Take it back"),
    });
    if (!sure) return;
    await run(
      async () => {
        setDetail(
          await apiRequest<ReviewDetail>(
            `/hr/reviews/${encodeURIComponent(id)}/reopen`,
            { method: "POST" },
          ),
        );
        onChanged();
      },
      p("تعذرت إعادة التقييم إلى مسودة.", "Could not take the review back."),
    );
  }

  async function acknowledge(id: string) {
    const title = p("تأكيد قراءة التقييم", "Confirm that you read the review");
    const confirmLabel = p("قرأته", "I read it");
    const message = p(
      "التأكيد يعني أنك قرأت التقييم، لا أنك توافق عليه.",
      "Confirming means that you read the review, not that you agree with it.",
    );
    let reply: string | null = null;
    if (fieldShown(layout, "reply")) {
      const answer = await askText({
        title,
        message,
        label: p("ردك (اختياري)", "Your reply (optional)"),
        maxLength: 1000,
        confirmLabel,
      });
      if (answer === null) return;
      reply = answer.trim() || null;
    } else if (!(await askConfirm({ title, message, confirmLabel }))) return;
    await run(
      async () => {
        setDetail(
          await apiRequest<ReviewDetail>(
            `/hr/reviews/${encodeURIComponent(id)}/acknowledge`,
            { method: "POST", body: { reply } },
          ),
        );
        onChanged();
      },
      p("تعذر تأكيد القراءة.", "Could not confirm it."),
    );
  }

  async function remove(id: string) {
    const sure = await askConfirm({
      title: p("حذف المسودة؟", "Delete the draft?"),
      message: p("لا يمكن استعادتها.", "It cannot be brought back."),
      tone: "danger",
      confirmLabel: p("حذف", "Delete"),
    });
    if (!sure) return;
    await run(
      async () => {
        await apiRequest<void>(`/hr/reviews/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        notify(p("حُذفت المسودة.", "Draft deleted."), { tone: "success" });
        onChanged();
        onClose();
      },
      p("تعذر حذف المسودة.", "Could not delete the draft."),
    );
  }

  const month = monthText(target.month, isArabic);
  const title =
    target.kind === "mine"
      ? p(`تقييمي عن ${month}`, `My review for ${month}`)
      : p(`تقييم ${target.name} عن ${month}`, `${target.name}, ${month}`);
  const reviewId = detail?.review?.id;

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={title}
      wide
    >
      {loadError ? (
        <InlineAlert
          action={
            <Button
              onClick={() => void load(() => true)}
              size="sm"
              variant="secondary"
            >
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={loadError}
        />
      ) : !detail ? (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={4} />
      ) : (
        <div className="space-y-5">
          {error && <InlineAlert message={error} />}
          {detail.can.write ? (
            <ReviewForm
              detail={detail}
              isArabic={isArabic}
              layout={layout}
              onRemove={() => {
                if (reviewId) void remove(reviewId);
              }}
              onSaved={(shared) => {
                notify(
                  shared
                    ? p("تمت مشاركة التقييم.", "Review shared.")
                    : p("حُفظت المسودة.", "Draft saved."),
                  { tone: "success" },
                );
                onChanged();
                onClose();
              }}
            />
          ) : (
            <ReviewView detail={detail} isArabic={isArabic} />
          )}
          <ReviewHistoryChart history={history} isArabic={isArabic} />
          {reviewId && (detail.can.reopen || detail.can.acknowledge) && (
            <div className="flex flex-wrap justify-end gap-2">
              {detail.can.reopen && (
                <Button
                  loading={busy}
                  onClick={() => void reopen(reviewId)}
                  variant="secondary"
                >
                  {p("إعادة إلى مسودة", "Take it back")}
                </Button>
              )}
              {detail.can.acknowledge && (
                <Button
                  loading={busy}
                  onClick={() => void acknowledge(reviewId)}
                >
                  {p("قرأت التقييم", "I read the review")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
