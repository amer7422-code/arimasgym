import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatNumber } from "../../shared/formatters";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, TextAreaField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { query } from "../hr/hrShared";
import MemberFile from "./MemberFile";
import {
  MOVES,
  balanceText,
  blockerText,
  duplicateError,
  fillText,
  localeOf,
  say,
  type MergeAnswer,
  type MergeMoves,
  type MergePreview,
} from "./duplicatesShared";

// SMALL-01: what a merge does, before it is done. The subscriptions, points, bookings and follow-ups move to the file that
// stays; the payments, invoices and visits stay on the closed file, which keeps its number and leads to the other one.
type Props = {
  /** The two files; the first one is proposed to stay. */
  pair: { keepId: string; duplicateId: string };
  isArabic: boolean;
  onClose: () => void;
  onMerged: (answer: MergeAnswer) => void;
};

const MIN_REASON = 3;

export default function MergeWindow({
  pair,
  isArabic,
  onClose,
  onMerged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = localeOf(isArabic);
  const [ids, setIds] = useState(pair);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    setPreview(null);
    apiRequest<MergePreview>(`/members/merge-preview${query(ids)}`)
      .then((answer) => {
        if (active) setPreview(answer);
      })
      .catch((failure: unknown) => {
        if (active)
          setError(
            duplicateError(
              failure,
              isArabic,
              isArabic
                ? "تعذر قراءة الملفين."
                : "Could not read the two files.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [ids, round, isArabic]);

  const moves = preview
    ? (Object.keys(MOVES) as (keyof MergeMoves)[]).filter(
        (key) => preview.moves[key] > 0,
      )
    : [];
  const blocked = (preview?.blockers.length ?? 0) > 0;
  const short = reason.trim().length < MIN_REASON;

  async function merge() {
    setChecked(true);
    if (!preview || blocked || short || saving) return;
    const sure = await askConfirm({
      title: p(
        `دمج ملف #${preview.duplicate.memberNo} في #${preview.keep.memberNo}؟`,
        `Merge file #${preview.duplicate.memberNo} into #${preview.keep.memberNo}?`,
      ),
      message: p(
        "يُغلق الملف الثاني نهائياً، ولا يوجد زر للتراجع.",
        "The second file is closed for good, and there is no undo.",
      ),
      tone: "danger",
      confirmLabel: p("دمج", "Merge"),
    });
    if (!sure) return;
    setSaving(true);
    setError(null);
    try {
      onMerged(
        await apiRequest<MergeAnswer>("/members/merge", {
          method: "POST",
          body: { ...ids, reason: reason.trim() },
        }),
      );
    } catch (failure) {
      setError(
        duplicateError(
          failure,
          isArabic,
          p("تعذر الدمج.", "Could not merge the files."),
        ),
      );
      // Something changed since the preview, so show what stops it now.
      setRound((count) => count + 1);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("دمج ملفين", "Merge two files")}
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void merge();
        }}
      >
        {error && <InlineAlert message={error} />}
        {!preview && !error && (
          <LoadingState label={p("جارٍ قراءة الملفين…", "Reading the files…")} />
        )}
        {preview && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <MemberFile
                isArabic={isArabic}
                member={preview.keep}
                role={p("يبقى", "Stays")}
              />
              <MemberFile
                isArabic={isArabic}
                member={preview.duplicate}
                role={p("يُغلق", "Is closed")}
              />
            </div>
            <Button
              disabled={saving}
              onClick={() => {
                setError(null);
                setIds({ keepId: ids.duplicateId, duplicateId: ids.keepId });
              }}
              size="sm"
              variant="secondary"
            >
              {p("بدّل بينهما", "Swap the two")}
            </Button>
            {blocked && (
              <div
                className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                role="alert"
              >
                <p className="font-bold">
                  {p("لا يمكن الدمج الآن", "The merge cannot be done now")}
                </p>
                <ul className="list-disc space-y-1 ps-5">
                  {preview.blockers.map((blocker) => (
                    <li key={blocker}>{blockerText(blocker, isArabic)}</li>
                  ))}
                  {preview.balances.map((balance) => (
                    <li key={balance.currency}>
                      <bdi>{balanceText(balance, isArabic)}</bdi>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="font-bold">
                  {p("ينتقل إلى الملف الباقي", "Moves to the file that stays")}
                </dt>
                <dd className="mt-1 text-slate-600">
                  {moves.length === 0
                    ? p("لا شيء ينتقل.", "Nothing to move.")
                    : moves
                        .map(
                          (key) =>
                            `${say(MOVES[key], isArabic)}: ${formatNumber(preview.moves[key], locale)}`,
                        )
                        .join(p("، ", ", "))}
                </dd>
              </div>
              {preview.fills.length > 0 && (
                <div>
                  <dt className="font-bold">
                    {p(
                      "يُكمل بيانات ناقصة في الملف الباقي",
                      "Fills empty details of the file that stays",
                    )}
                  </dt>
                  <dd className="mt-1 text-slate-600">
                    {preview.fills
                      .map((fill) => fillText(fill, isArabic))
                      .join(p("، ", ", "))}
                  </dd>
                </div>
              )}
              <div>
                <dt className="font-bold">
                  {p("يبقى في الملف المغلق", "Stays on the closed file")}
                </dt>
                <dd className="mt-1 text-slate-600">
                  {p(
                    `الدفعات: ${formatNumber(preview.stays.payments, locale)}، الفواتير: ${formatNumber(preview.stays.invoices, locale)}، الزيارات: ${formatNumber(preview.stays.visits, locale)}. يُفتح الملف المغلق من ملف العضو.`,
                    `Payments: ${formatNumber(preview.stays.payments, locale)}, invoices: ${formatNumber(preview.stays.invoices, locale)}, visits: ${formatNumber(preview.stays.visits, locale)}. The closed file opens from the member's file.`,
                  )}
                </dd>
              </div>
            </dl>
            <TextAreaField
              disabled={blocked}
              error={
                checked && short && !blocked
                  ? p("اكتب سبب الدمج.", "Write the reason for the merge.")
                  : undefined
              }
              label={p("سبب الدمج", "Reason for the merge")}
              maxLength={500}
              name="reason"
              onChange={(event) => setReason(event.target.value)}
              required
              value={reason}
            />
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button
            disabled={!preview || blocked}
            loading={saving}
            type="submit"
            variant="danger"
          >
            {p("دمج الملفين", "Merge the files")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
