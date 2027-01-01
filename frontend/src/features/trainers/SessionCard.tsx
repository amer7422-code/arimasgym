import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { notify } from "../../shared/ui/Toast";
import {
  APPOINTMENT_STATES,
  TRAINER_WORDS,
  markDone,
  say,
  trainerError,
  type Appointment,
} from "./trainerFile";
import type { PlanTarget } from "./PlanSessionModal";

// TRN-FILE-01: one planned session and what may be done with it: move or cancel before it starts, done or missed once
// it has, another time for a missed one, and a manager's undo. The server checks every step again.

type Props = {
  row: Appointment;
  layout: ScreenLayout;
  isArabic: boolean;
  /** The trainer's name shows where several trainers are in one list. */
  showTrainer?: boolean;
  showDate?: boolean;
  /** Left out where this screen only shows the session. */
  onPlan?: (target: PlanTarget) => void;
  onChanged: () => void;
};

export default function SessionCard({
  row,
  layout,
  isArabic,
  showTrainer = false,
  showDate = false,
  onPlan,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const manages = auth.hasPermission("trainer.schedule.manage");
  const mayChange =
    manages ||
    (row.trainerId === auth.user?.id &&
      auth.hasPermission("trainer.schedule.own"));
  const started = Date.parse(row.startsAt) <= Date.now();
  const planned = row.status === "PLANNED";
  const state = APPOINTMENT_STATES[row.status];
  const plans = mayChange && isShown(layout, "buttons", "plan");
  const decides =
    mayChange && planned && started && isShown(layout, "buttons", "decide");

  async function run(
    step: () => Promise<Appointment | null>,
    done: string,
    failed: string,
  ) {
    setBusy(true);
    try {
      if (!(await step())) return;
      notify(done, { tone: "success" });
      onChanged();
    } catch (reason) {
      notify(trainerError(reason, isArabic, failed), { tone: "error" });
      // Somebody may have changed it meanwhile, so the list is read again.
      onChanged();
    } finally {
      setBusy(false);
    }
  }
  const send = (step: string, body: object = {}) =>
    apiRequest<Appointment>(
      `/trainers/appointments/${encodeURIComponent(row.id)}/${step}`,
      { method: "POST", body },
    );

  const done = () =>
    run(
      () => markDone(row, isArabic),
      p("سُجّلت الجلسة.", "The session is recorded."),
      p("تعذر تسجيل الجلسة.", "Could not record the session."),
    );
  const missed = () =>
    run(
      async () =>
        (await askConfirm({
          title: p(
            `لم يحضر ${row.member.fullName}؟`,
            `Did ${row.member.fullName} miss the session?`,
          ),
          message: p(
            "لا تُخصم جلسة من رصيده، ويمكنك حجز موعد بديل.",
            "No session is deducted, and you can plan another time.",
          ),
          confirmLabel: p("لم يحضر", "Missed"),
          cancelLabel: p("رجوع", "Back"),
        }))
          ? send("missed")
          : null,
      p("سُجّل الغياب عن الجلسة.", "Marked as missed."),
      p("تعذر تسجيل الغياب.", "Could not mark it as missed."),
    );
  const cancel = () =>
    run(
      async () => {
        const reason = (
          await askText({
            title: p("إلغاء هذه الجلسة؟", "Cancel this session?"),
            message: p(
              "لا تُخصم جلسة من الرصيد، ويبقى السبب في السجل.",
              "No session is deducted, and the reason stays in the history.",
            ),
            label: p("السبب (3 أحرف على الأقل)", "Reason (at least 3 letters)"),
            required: true,
            maxLength: 300,
            tone: "danger",
            confirmLabel: p("إلغاء الجلسة", "Cancel the session"),
            cancelLabel: p("رجوع", "Back"),
          })
        )?.trim();
        if (!reason) return null;
        if (reason.length < 3)
          throw new Error(
            p(
              "اكتب سبباً من 3 أحرف على الأقل.",
              "Write a reason of at least 3 letters.",
            ),
          );
        return send("cancel", { reason });
      },
      p("أُلغيت الجلسة.", "The session is cancelled."),
      p("تعذر إلغاء الجلسة.", "Could not cancel the session."),
    );
  const reopen = () =>
    run(
      async () =>
        (await askConfirm({
          title: p("إعادة الجلسة إلى محجوزة؟", "Put this session back?"),
          message: p(
            "استخدمها إن سُجّلت الجلسة بالخطأ.",
            "Use it when the session was marked by mistake.",
          ),
          confirmLabel: p("إعادة", "Put back"),
          cancelLabel: p("رجوع", "Back"),
        }))
          ? send("reopen")
          : null,
      p("عادت الجلسة محجوزة.", "The session is planned again."),
      p("تعذرت إعادة الجلسة.", "Could not put the session back."),
    );

  const who = <span className="sr-only">{row.member.fullName}</span>;
  const canReopen =
    manages &&
    isShown(layout, "buttons", "decide") &&
    (row.status === "MISSED" || row.status === "DONE") &&
    !row.sessionRecorded &&
    !row.madeUp;
  return (
    <div className="grid gap-2 rounded-xl border border-border-default bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold tabular-nums">
            {showDate && (
              <span>{formatDate(row.date, isArabic ? "ar-EG" : "en-GB")} </span>
            )}
            <bdi dir="ltr">
              {row.start} – {row.end}
            </bdi>
          </p>
          <a
            className="font-bold text-indigo-700 underline"
            href={`#/members/${encodeURIComponent(row.member.id)}`}
          >
            {row.member.fullName}
          </a>
          <p className="text-xs text-slate-500">
            {row.plan}
            {showTrainer && ` · ${row.trainerName}`}
          </p>
        </div>
        <StatusBadge status={state.status} tone={state.tone}>
          {say(state, isArabic)}
        </StatusBadge>
      </div>
      {row.makeUpForId && (
        <p className="text-xs text-slate-500">
          {p("موعد بديل لجلسة فائتة", "Stands in for a missed session")}
        </p>
      )}
      {row.madeUp && (
        <p className="text-xs text-slate-500">
          {p("لها موعد بديل", "Has another time")}
        </p>
      )}
      {row.note && <p className="text-sm text-slate-600">{row.note}</p>}
      {row.reason && (
        <p className="text-sm text-slate-600">
          {p("السبب:", "Reason:")} {row.reason}
        </p>
      )}
      {row.problem && (
        <p className="text-xs text-amber-700">
          {say(TRAINER_WORDS[row.problem]!, isArabic)}
        </p>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {decides && (
          <>
            <Button disabled={busy} onClick={() => void done()} size="sm">
              {p("تمت", "Done")}
              {who}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void missed()}
              size="sm"
              variant="secondary"
            >
              {p("لم يحضر", "Missed")}
              {who}
            </Button>
          </>
        )}
        {plans && planned && onPlan && (
          <Button
            disabled={busy}
            onClick={() => onPlan({ kind: "move", row })}
            size="sm"
            variant="tertiary"
          >
            {p("نقل", "Move")}
            {who}
          </Button>
        )}
        {plans && planned && (
          <Button
            disabled={busy}
            onClick={() => void cancel()}
            size="sm"
            variant="tertiary"
          >
            {p("إلغاء", "Cancel")}
            {who}
          </Button>
        )}
        {plans &&
          onPlan &&
          row.status === "MISSED" &&
          !row.madeUp &&
          isShown(layout, "buttons", "makeUp") && (
            <Button
              disabled={busy}
              onClick={() => onPlan({ kind: "makeUp", row })}
              size="sm"
              variant="secondary"
            >
              {p("موعد بديل", "Another time")}
              {who}
            </Button>
          )}
        {canReopen && (
          <Button
            disabled={busy}
            onClick={() => void reopen()}
            size="sm"
            variant="tertiary"
          >
            {p("إعادة", "Put back")}
            {who}
          </Button>
        )}
      </div>
    </div>
  );
}
