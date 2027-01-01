import { useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { notify } from "../../shared/ui/Toast";
import {
  DOCUMENT_STATES,
  LEVELS,
  TRAINING_STATES,
  dayText,
  momentText,
  peopleError,
  say,
  typeName,
  warningState,
} from "./peopleShared";
import { reloadMyRecords, useMyRecords } from "./myRecordsStore";

// HR-PEOPLE-09: what the club has for this person: news, their warnings, their training and the last days of their own
// papers. Only their own; a manager's view is the staff affairs page.
export default function MyRecordsSection({ isArabic }: { isArabic: boolean }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const records = useMyRecords(auth.user?.id ?? null);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, path: string, body?: unknown, done?: string) {
    if (busy) return;
    setBusy(id);
    try {
      await apiRequest(`/hr/my-records/${path}`, { method: "POST", body });
      await reloadMyRecords();
      if (done) notify(done, { tone: "success" });
    } catch (reason) {
      notify(
        peopleError(reason, isArabic, p("تعذر الحفظ.", "Could not save.")),
        { tone: "error" },
      );
    } finally {
      setBusy(null);
    }
  }

  async function answer(id: string) {
    const reply = await askText({
      title: p("تأكيد الاطلاع", "Confirm you saw it"),
      message: p(
        "التأكيد يعني أنك قرأته، لا أنك موافق عليه. يمكنك كتابة ردك مرة واحدة.",
        "Confirming means you read it, not that you agree. You can write your answer once.",
      ),
      label: p("ردك (اختياري)", "Your answer (optional)"),
      maxLength: 1000,
      confirmLabel: p("اطّلعت عليه", "I read it"),
    });
    if (reply === null) return;
    await act(
      id,
      `warnings/${encodeURIComponent(id)}/acknowledge`,
      { reply: reply.trim() || null },
      p("سُجّل اطلاعك.", "Recorded."),
    );
  }

  if (!records) return null;
  const { announcements, warnings, training, documents } = records;
  if (
    announcements.length +
      warnings.length +
      training.length +
      documents.length ===
    0
  )
    return null;

  return (
    <section
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm"
      id="my-records"
    >
      <h2 className="font-extrabold">{p("ما يخصني", "For me")}</h2>
      {announcements.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-bold text-slate-600">
            {p("الإعلانات", "Announcements")}
          </h3>
          <ul className="divide-y divide-slate-100">
            {announcements.map((row) => (
              <li className="space-y-1 py-3" key={row.id}>
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  {row.title}
                  {row.mustRead && !row.readAt && (
                    <StatusBadge tone="warning">
                      {p("قراءته مطلوبة", "Must be read")}
                    </StatusBadge>
                  )}
                </p>
                <p className="whitespace-pre-line">{row.body}</p>
                <p className="text-xs text-slate-500">
                  {row.branchName ?? p("كل الفروع", "Every branch")} ·{" "}
                  {momentText(row.createdAt, isArabic)}
                </p>
                {row.readAt ? (
                  <p className="text-xs text-slate-500">
                    {p("قرأته", "You read it")}{" "}
                    {momentText(row.readAt, isArabic)}
                  </p>
                ) : (
                  <Button
                    loading={busy === row.id}
                    onClick={() =>
                      void act(
                        row.id,
                        `announcements/${encodeURIComponent(row.id)}/read`,
                      )
                    }
                    size="sm"
                    variant="secondary"
                  >
                    {p("قرأته", "I read it")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-bold text-slate-600">
            {p("الإنذارات", "Warnings")}
          </h3>
          <ul className="divide-y divide-slate-100">
            {warnings.map((row) => {
              const state = warningState(row);
              return (
                <li className="space-y-1 py-3" key={row.id}>
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {say(LEVELS[row.level], isArabic)}
                    <StatusBadge tone={state.tone}>
                      {say(state, isArabic)}
                    </StatusBadge>
                    <span className="text-xs font-normal text-slate-500">
                      {dayText(row.happenedOn, isArabic)}
                    </span>
                  </p>
                  <p className="whitespace-pre-line">{row.reason}</p>
                  {row.requiredAction && (
                    <p className="whitespace-pre-line">
                      <strong>{p("المطلوب: ", "What to do: ")}</strong>
                      {row.requiredAction}
                    </p>
                  )}
                  {row.employeeReply && (
                    <p className="whitespace-pre-line text-slate-600">
                      <strong>{p("ردك: ", "Your answer: ")}</strong>
                      {row.employeeReply}
                    </p>
                  )}
                  {row.status === "ISSUED" && !row.acknowledgedAt && (
                    <Button
                      loading={busy === row.id}
                      onClick={() => void answer(row.id)}
                      size="sm"
                      variant="secondary"
                    >
                      {p("تأكيد الاطلاع", "Confirm you saw it")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {training.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-bold text-slate-600">
            {p("التدريب", "Training")}
          </h3>
          <ul className="divide-y divide-slate-100">
            {training.map((row) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={row.id}
              >
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {row.course.name}
                    <StatusBadge tone={TRAINING_STATES[row.state].tone}>
                      {say(TRAINING_STATES[row.state], isArabic)}
                    </StatusBadge>
                  </p>
                  <p className="text-xs text-slate-500">
                    {row.completedOn
                      ? `${p("أنهيته", "Finished")} ${dayText(row.completedOn, isArabic)}`
                      : row.dueOn
                        ? `${p("حتى", "Until")} ${dayText(row.dueOn, isArabic)}`
                        : p("بلا موعد", "No date")}
                    {row.validUntil &&
                      ` · ${p("صالح حتى", "valid until")} ${dayText(row.validUntil, isArabic)}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.course.link && (
                    <a
                      className="secondary-button"
                      href={row.course.link}
                      rel="noreferrer noopener"
                      target="_blank"
                    >
                      {p("فتح المادة", "Open the material")}
                    </a>
                  )}
                  {(row.state === "ASSIGNED" || row.state === "OVERDUE") && (
                    <Button
                      loading={busy === row.id}
                      onClick={() =>
                        void act(
                          row.id,
                          `training/${encodeURIComponent(row.id)}/report`,
                          undefined,
                          p(
                            "أُبلغ المدير ليؤكد.",
                            "Your manager will confirm it.",
                          ),
                        )
                      }
                      size="sm"
                      variant="secondary"
                    >
                      {p("أنهيته", "I finished it")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {documents.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-bold text-slate-600">
            {p("مستنداتي", "My documents")}
          </h3>
          <ul className="divide-y divide-slate-100">
            {documents.map((row) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-2"
                key={row.id}
              >
                <span className="font-semibold">
                  {typeName(row.type, isArabic)}
                </span>
                <span className="flex items-center gap-2">
                  {row.expiresOn && (
                    <span className="text-xs text-slate-500">
                      {dayText(row.expiresOn, isArabic)}
                    </span>
                  )}
                  <StatusBadge tone={DOCUMENT_STATES[row.state].tone}>
                    {say(DOCUMENT_STATES[row.state], isArabic)}
                  </StatusBadge>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
