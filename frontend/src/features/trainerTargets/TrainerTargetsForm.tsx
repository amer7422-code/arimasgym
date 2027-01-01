import { useMemo, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import {
  cents,
  fromCents,
  money,
  monthText,
  percentText,
  readAmount,
} from "../targets/targetsShared";
import {
  MAX_SESSIONS,
  readWhole,
  sessionsText,
  trainerTargetError,
  type TrainerTargetRow,
  type TrainerTargets,
} from "./trainerTargetsShared";

// TRN-TARGETS-01: one month's targets in one window, each trainer with what they did the month before. Only what changed is
// sent. An empty number of sessions takes a target off. Nobody finds themselves in the list.
type Props = {
  data: TrainerTargets;
  layout: ScreenLayout;
  isArabic: boolean;
  /** The writer, who cannot write their own target. */
  me: string | undefined;
  onClose: () => void;
  onSaved: (data: TrainerTargets) => void;
};
type Draft = { sessions: string; renewal: string; bonus: string; note: string };
/** What the server gets for one trainer: a target, or no sessions to take it off. */
type Entry = {
  trainerId: string;
  sessions: number | null;
  renewalPercent?: number | null;
  bonus?: string | null;
  note?: string | null;
};

const draftOf = ({ target }: TrainerTargetRow): Draft => ({
  sessions: target ? String(target.sessions) : "",
  renewal: target?.renewalPercent ? String(target.renewalPercent) : "",
  bonus: target?.bonus?.replace(/\.00$/, "") ?? "",
  note: target?.note ?? "",
});

export default function TrainerTargetsForm({
  data,
  layout,
  isArabic,
  me,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const rows = useMemo(
    () =>
      data.trainers
        .filter((row) => row.trainer.id !== me && (row.trains || row.target))
        .sort((a, b) =>
          (a.trainer.name ?? "").localeCompare(b.trainer.name ?? "", "ar"),
        ),
    [data, me],
  );
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(rows.map((row) => [row.trainer.id, draftOf(row)])),
  );
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shows = {
    renewal: fieldShown(layout, "renewal"),
    bonus: fieldShown(layout, "bonus"),
    note: fieldShown(layout, "note"),
  };

  const write = (id: string, change: Partial<Draft>) =>
    setDrafts((all) => {
      const old = all[id];
      return old ? { ...all, [id]: { ...old, ...change } } : all;
    });
  const wrong = (draft: Draft) => {
    const used = draft.sessions.trim() !== "";
    return {
      // A bonus or a percentage alone asks for nothing that can be reached.
      sessions: used
        ? readWhole(draft.sessions, MAX_SESSIONS) === undefined
        : draft.renewal.trim() !== "" || draft.bonus.trim() !== "",
      renewal: used && readWhole(draft.renewal, 100) === undefined,
      bonus:
        used && draft.bonus.trim() !== "" && readAmount(draft.bonus) === null,
    };
  };

  // What the month costs if everybody reaches their target.
  const together = rows.reduce((sum, row) => {
    const draft = drafts[row.trainer.id];
    const amount = draft?.sessions.trim() ? readAmount(draft.bonus) : null;
    return amount ? sum + cents(amount) : sum;
  }, 0);

  async function save() {
    setChecked(true);
    const stops = (row: TrainerTargetRow) => {
      const draft = drafts[row.trainer.id];
      // Clearing the sessions of a written target takes all of it off.
      const taken = row.target !== null && draft?.sessions.trim() === "";
      return !taken && draft && Object.values(wrong(draft)).some(Boolean);
    };
    if (saving || rows.some(stops)) return;
    const targets = rows.flatMap((row): Entry[] => {
      const trainerId = row.trainer.id;
      const draft = drafts[trainerId];
      if (!draft) return [];
      const sessions = readWhole(draft.sessions, MAX_SESSIONS) ?? null;
      if (sessions === null)
        return row.target ? [{ trainerId, sessions: null }] : [];
      const renewalPercent = readWhole(draft.renewal, 100) ?? null;
      const bonus = readAmount(draft.bonus);
      const note = draft.note.trim() || null;
      const same =
        row.target &&
        row.target.sessions === sessions &&
        row.target.renewalPercent === renewalPercent &&
        cents(row.target.bonus ?? "0") === cents(bonus ?? "0") &&
        row.target.note === note;
      // A field the settings hide is not sent, so the server keeps what it holds.
      return same
        ? []
        : [
            {
              trainerId,
              sessions,
              ...(shows.renewal ? { renewalPercent } : {}),
              ...(shows.bonus ? { bonus } : {}),
              ...(shows.note ? { note } : {}),
            },
          ];
    });
    if (targets.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<TrainerTargets>("/trainer-targets", {
          method: "PUT",
          body: { branchId: data.branchId, month: data.month, targets },
        }),
      );
    } catch (reason) {
      setError(
        trainerTargetError(
          reason,
          isArabic,
          p("تعذر حفظ الأهداف.", "Could not save the targets."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `أهداف المدربين في ${monthText(data.month, true)}`,
        `Trainers' targets for ${monthText(data.month, false)}`,
      )}
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <p className="text-sm text-slate-500">
          {shows.bonus
            ? p(
                `اترك عدد الجلسات فارغاً لمن لا هدف له. المكافأة بعملة الفرع (${data.currency})، وتدخل كشف راتب الشهر حين يتحقق كل ما كُتب، وتُزاد على مبلغ الجلسة في العمولات إن كان مكتوباً.`,
                `Leave the sessions empty for whoever has no target. The bonus is in the branch's currency (${data.currency}) and goes on the month's payslip once everything written is reached, on top of the amount per session in the commissions.`,
              )
            : p(
                "اترك عدد الجلسات فارغاً لمن لا هدف له.",
                "Leave the sessions empty for whoever has no target.",
              )}
        </p>
        {rows.length === 0 && (
          <p className="text-sm font-semibold">
            {p(
              "لا مدرب آخر في هذا الفرع تكتب له هدفاً.",
              "No other trainer at this branch to write a target for.",
            )}
          </p>
        )}
        {rows.map((row) => {
          const { id } = row.trainer;
          const draft = drafts[id];
          if (!draft) return null;
          const name = row.trainer.name ?? p("بلا اسم", "No name");
          const taken = row.target !== null && draft.sessions.trim() === "";
          const bad = checked && !taken ? wrong(draft) : null;
          return (
            <fieldset
              className="space-y-3 rounded-2xl border border-slate-200 p-3 sm:p-4"
              key={id}
            >
              <legend className="sr-only">{name}</legend>
              <div className="flex flex-wrap items-center gap-3">
                <Monogram id={id} name={name} />
                <span className="min-w-0 flex-1 font-bold">{name}</span>
                <span className="text-xs text-slate-500">
                  {p("الشهر السابق: ", "Month before: ")}
                  {sessionsText(row.previous.sessions, isArabic)}
                  {row.previous.renewalShare !== null &&
                    p(
                      `، وجدّد ${percentText(row.previous.renewalShare, true)}`,
                      `, ${percentText(row.previous.renewalShare, false)} renewed`,
                    )}
                </span>
              </div>
              {!row.trains && (
                <p className="text-xs text-amber-800">
                  {p(
                    "لم يعد مدرباً في هذا الفرع: يمكن حذف هدفه فقط.",
                    "No longer a trainer at this branch: the target can only be taken off.",
                  )}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <TextField
                  error={
                    bad?.sessions
                      ? p(
                          "اكتب عدد الجلسات، مثل 80.",
                          "Write the number of sessions, like 80.",
                        )
                      : undefined
                  }
                  inputMode="numeric"
                  label={p("عدد الجلسات", "Sessions")}
                  name={`sessions-${id}`}
                  onChange={(event) =>
                    write(id, { sessions: event.target.value })
                  }
                  value={draft.sessions}
                />
                {shows.renewal && (
                  <TextField
                    error={
                      bad?.renewal
                        ? p(
                            "اكتب رقماً من 1 إلى 100.",
                            "Write a number from 1 to 100.",
                          )
                        : undefined
                    }
                    helpText={p(
                      "ممن تنتهي اشتراكاتهم في الشهر. فارغ: الجلسات وحدها.",
                      "Of the subscriptions that end in the month. Empty: sessions only.",
                    )}
                    inputMode="numeric"
                    label={p("نسبة التجديد (%)", "Renewed (%)")}
                    name={`renewal-${id}`}
                    onChange={(event) =>
                      write(id, { renewal: event.target.value })
                    }
                    value={draft.renewal}
                  />
                )}
                {shows.bonus && (
                  <TextField
                    error={
                      bad?.bonus
                        ? p(
                            "اكتب مبلغاً أكبر من صفر، مثل 500.",
                            "Write an amount above zero, like 500.",
                          )
                        : undefined
                    }
                    inputMode="decimal"
                    label={p("المكافأة", "Bonus")}
                    name={`bonus-${id}`}
                    onChange={(event) =>
                      write(id, { bonus: event.target.value })
                    }
                    value={draft.bonus}
                  />
                )}
              </div>
              {shows.note && draft.sessions.trim() !== "" && (
                <TextField
                  helpText={p(
                    "يقرؤها صاحب الهدف.",
                    "Whoever has the target reads it.",
                  )}
                  label={p("ملاحظة", "Note")}
                  maxLength={300}
                  name={`note-${id}`}
                  onChange={(event) => write(id, { note: event.target.value })}
                  value={draft.note}
                />
              )}
            </fieldset>
          );
        })}
        {shows.bonus && together > 0 && (
          <p className="text-sm font-semibold" role="status">
            {p(
              "لو حقق الجميع أهدافهم زادت الرواتب ",
              "If everybody reaches their target, salaries rise by ",
            )}
            <bdi className="tabular-nums">
              {money(fromCents(together), data.currency, isArabic)}
            </bdi>
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={rows.length === 0} loading={saving} type="submit">
            {p("حفظ الأهداف", "Save the targets")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
