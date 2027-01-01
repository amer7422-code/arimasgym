import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import {
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { Stepper } from "../../shared/ui/Stepper";
import { Users } from "../../shared/ui/solidGlyphs";
import {
  clockToMinute,
  durationText,
  isoDay,
  newIdempotencyKey,
  query,
} from "../hr/hrShared";
import type { TrainerWorkspace } from "../hr/staffScreensShared";
import {
  TRAINER_WORDS,
  say,
  trainerError,
  type Appointment,
  type PlanAnswer,
} from "./trainerFile";
import type { MembersAnswer } from "./trainersDesk";

// TRN-FILE-01: plans a session, moves one, or gives a missed one another time. The member is picked from the trainer's
// own members who still have sessions. Nothing is deducted here. Weeks that cannot be planned are named after saving.

export type PlanTarget =
  | {
      kind: "new";
      trainerId?: string;
      date?: string;
      /** From a member's own file: the member is already known, so nobody is picked. */
      member?: { subscriptionId: string; name: string };
    }
  | { kind: "move"; row: Appointment }
  | { kind: "makeUp"; row: Appointment };
type Choice = { subscriptionId: string; memberId: string; text: string };
type Props = {
  target: PlanTarget;
  branchId: string;
  trainers: { id: string; name: string }[];
  /** True when the trainer plans for themselves and reads their members from their own page. */
  own: boolean;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  /** Said once it is saved, and again when the person has read which weeks were left out. */
  onSaved: () => void;
};

const DURATIONS = [30, 45, 60, 75, 90, 120];

async function choicesOf(
  own: boolean,
  branchId: string,
  trainerId: string,
  isArabic: boolean,
): Promise<Choice[]> {
  const left = (sessions: number) =>
    isArabic ? `متبقٍ ${sessions}` : `${sessions} left`;
  if (own) {
    const answer = await apiRequest<TrainerWorkspace>("/hr/trainer/me");
    return answer.members
      .filter(
        (row) => row.status === "ACTIVE" && (row.trainerSessions ?? 0) > 0,
      )
      .map((row) => ({
        subscriptionId: row.subscriptionId,
        memberId: row.memberId,
        text: `${row.memberName} · ${row.planName} · ${left(row.trainerSessions ?? 0)}`,
      }));
  }
  const answer = await apiRequest<MembersAnswer>(
    `/trainers/members${query({ branchId, trainerId })}`,
  );
  return answer.rows
    .filter((row) => row.status === "ACTIVE" && (row.sessionsLeft ?? 0) > 0)
    .map((row) => ({
      subscriptionId: row.subscriptionId,
      memberId: row.member.id,
      text: `${row.member.fullName} · ${row.plan} · ${left(row.sessionsLeft ?? 0)}`,
    }));
}

const minutesBetween = (row: Appointment) =>
  Math.round((Date.parse(row.endsAt) - Date.parse(row.startsAt)) / 60_000);

export default function PlanSessionModal({
  target,
  branchId,
  trainers,
  own,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const row = target.kind === "new" ? null : target.row;
  const moving = target.kind === "move";
  const known = target.kind === "new" ? target.member : undefined;
  // Nobody to pick: the session or the member is already chosen.
  const fixed = moving || known !== undefined;
  const [trainerId, setTrainerId] = useState(
    row?.trainerId ??
      (target.kind === "new" ? target.trainerId : undefined) ??
      (trainers.length === 1 ? (trainers[0]?.id ?? "") : ""),
  );
  const [choices, setChoices] = useState<Choice[] | null>(fixed ? [] : null);
  const [draft, setDraft] = useState({
    subscriptionId: row?.subscriptionId ?? known?.subscriptionId ?? "",
    date: moving
      ? row!.date
      : (target.kind === "new" && target.date) || isoDay(new Date()),
    time: row?.start ?? "18:00",
    duration: String(row ? minutesBetween(row) : 60),
    weeks: "1",
    note: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partly, setPartly] = useState<PlanAnswer | null>(null);
  // One key for one press of save: sent twice by a weak connection, it is still one session.
  const [key, setKey] = useState(newIdempotencyKey);
  const change = (next: Partial<typeof draft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setKey(newIdempotencyKey());
  };

  useEffect(() => {
    if (fixed || !trainerId) return;
    let active = true;
    setChoices(null);
    setError(null);
    choicesOf(own, branchId, trainerId, isArabic)
      .then((loaded) => {
        if (!active) return;
        const list = row
          ? loaded.filter((choice) => choice.memberId === row.member.id)
          : loaded;
        setChoices(list);
        setDraft((current) => ({
          ...current,
          subscriptionId: list.some(
            (choice) => choice.subscriptionId === current.subscriptionId,
          )
            ? current.subscriptionId
            : list.length === 1
              ? list[0]!.subscriptionId
              : "",
        }));
      })
      .catch((reason) => {
        if (active)
          setError(
            trainerError(
              reason,
              isArabic,
              isArabic ? "تعذر تحميل الأعضاء." : "Could not load the members.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [fixed, trainerId, own, branchId, isArabic, row]);

  const minute = clockToMinute(draft.time);
  const weeks = Number(draft.weeks);
  const missing = {
    trainer: trainerId ? "" : p("اختر المدرب.", "Choose the trainer."),
    member:
      fixed || draft.subscriptionId
        ? ""
        : p("اختر العضو.", "Choose the member."),
    date: draft.date ? "" : p("اختر اليوم.", "Choose the day."),
    time: minute === null ? p("اختر الساعة.", "Choose the time.") : "",
    weeks:
      Number.isInteger(weeks) && weeks >= 1 && weeks <= 12
        ? ""
        : p("من 1 إلى 12 أسبوعاً.", "From 1 to 12 weeks."),
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (name: keyof typeof missing) =>
    checked && missing[name] ? missing[name] : undefined;
  const repeats = target.kind === "new" && isShown(layout, "buttons", "repeat");

  async function save() {
    setChecked(true);
    if (!complete || saving || minute === null) return;
    setSaving(true);
    setError(null);
    const time = { date: draft.date, minute, duration: Number(draft.duration) };
    try {
      if (moving) {
        await apiRequest<Appointment>(
          `/trainers/appointments/${encodeURIComponent(row!.id)}/move`,
          { method: "POST", body: time },
        );
        onSaved();
        return;
      }
      const answer = await apiRequest<PlanAnswer>("/trainers/appointments", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: {
          branchId,
          subscriptionId: draft.subscriptionId,
          ...time,
          note: draft.note.trim() || null,
          ...(repeats ? { weeks } : {}),
          ...(target.kind === "makeUp" ? { makeUpForId: row!.id } : {}),
        },
      });
      if (answer.skipped.length > 0) setPartly(answer);
      else onSaved();
    } catch (reason) {
      setError(
        trainerError(
          reason,
          isArabic,
          p("تعذر حجز الجلسة.", "Could not plan the session."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const title = moving
    ? p("نقل الجلسة إلى وقت آخر", "Move the session")
    : target.kind === "makeUp"
      ? p("موعد بديل للجلسة الفائتة", "Another time for the missed session")
      : p("حجز جلسة", "Plan a session");

  if (partly)
    return (
      <Modal
        asksBeforeLosing={false}
        closeLabel={p("إغلاق", "Close")}
        onClose={onSaved}
        title={p(
          `حُجزت ${partly.created.length} من ${partly.created.length + partly.skipped.length}`,
          `${partly.created.length} of ${partly.created.length + partly.skipped.length} planned`,
        )}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {p("هذه الأسابيع لم تُحجز:", "These weeks were not planned:")}
          </p>
          <ul className="grid gap-2 text-sm">
            {partly.skipped.map((item) => (
              <li className="rounded-xl bg-slate-50 p-3" key={item.date}>
                <strong>{formatDate(item.date, locale)}</strong>{" "}
                {TRAINER_WORDS[item.problem]
                  ? say(TRAINER_WORDS[item.problem]!, isArabic)
                  : item.problem}
              </li>
            ))}
          </ul>
          <Button onClick={onSaved}>{p("تم", "Done")}</Button>
        </div>
      </Modal>
    );

  const noMembers = !fixed && choices?.length === 0;
  return (
    <Modal closeLabel={p("إغلاق", "Close")} onClose={onClose} title={title}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        {row && (
          <p className="rounded-xl bg-slate-50 p-3 text-sm">
            <strong>{row.member.fullName}</strong> ·{" "}
            {p(`المدرب ${row.trainerName}`, `Trainer ${row.trainerName}`)} ·{" "}
            {formatDate(row.date, locale)} <bdi dir="ltr">{row.start}</bdi>
          </p>
        )}
        {known && (
          <p className="rounded-xl bg-slate-50 p-3 text-sm">
            <strong>{known.name}</strong>
            {trainers[0] &&
              p(
                ` · المدرب ${trainers[0].name}`,
                ` · Trainer ${trainers[0].name}`,
              )}
          </p>
        )}
        {!fixed && !row && trainers.length > 1 && (
          <SelectField
            error={shown("trainer")}
            label={p("المدرب", "Trainer")}
            name="trainer"
            onChange={(event) => setTrainerId(event.target.value)}
            required
            value={trainerId}
          >
            <option value="">{p("اختر المدرب", "Choose a trainer")}</option>
            {trainers.map((trainer) => (
              <option key={trainer.id} value={trainer.id}>
                {trainer.name}
              </option>
            ))}
          </SelectField>
        )}
        {!fixed && trainerId && !noMembers && (
          <SelectField
            disabled={choices === null}
            error={shown("member")}
            label={p("العضو", "Member")}
            name="member"
            onChange={(event) => change({ subscriptionId: event.target.value })}
            required
            value={draft.subscriptionId}
          >
            <option value="">
              {choices === null
                ? p("جارٍ التحميل…", "Loading…")
                : p("اختر العضو", "Choose a member")}
            </option>
            {(choices ?? []).map((choice) => (
              <option key={choice.subscriptionId} value={choice.subscriptionId}>
                {choice.text}
              </option>
            ))}
          </SelectField>
        )}
        {noMembers && (
          <EmptyState
            description={p(
              "تُحجز الجلسة لعضو اشتراكه ساري مع هذا المدرب وفي رصيده جلسات.",
              "A session is planned for a member who is with this trainer and has sessions left.",
            )}
            icon={<Users className="h-6 w-6" />}
            title={p("لا عضو لديه جلسات متبقية", "No member has sessions left")}
          />
        )}
        {!noMembers && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                error={shown("date")}
                label={p("اليوم", "Day")}
                min={isoDay(new Date())}
                name="date"
                onChange={(event) => change({ date: event.target.value })}
                required
                type="date"
                value={draft.date}
              />
              <TextField
                error={shown("time")}
                label={p("الساعة", "Time")}
                name="time"
                onChange={(event) => change({ time: event.target.value })}
                required
                type="time"
                value={draft.time}
              />
              <SelectField
                label={p("المدة", "Length")}
                name="duration"
                onChange={(event) => change({ duration: event.target.value })}
                value={draft.duration}
              >
                {[...new Set([...DURATIONS, Number(draft.duration)])]
                  .sort((a, b) => a - b)
                  .map((length) => (
                    <option key={length} value={length}>
                      {durationText(length, isArabic)}
                    </option>
                  ))}
              </SelectField>
            </div>
            {repeats && (
              <label className="grid gap-1 text-sm font-bold">
                {p("عدد الأسابيع", "Number of weeks")}
                <Stepper>
                  <input
                    className="form-control"
                    inputMode="numeric"
                    max={12}
                    min={1}
                    name="weeks"
                    onChange={(event) => change({ weeks: event.target.value })}
                    type="number"
                    value={draft.weeks}
                  />
                </Stepper>
                <span className="font-normal text-slate-500">
                  {shown("weeks") ??
                    p(
                      "نفس اليوم والساعة كل أسبوع. الأسبوع المشغول لا يُحجز ويظهر لك اسمه.",
                      "The same day and time every week. A busy week is left out and shown to you.",
                    )}
                </span>
              </label>
            )}
            {!moving && fieldShown(layout, "sessionNote") && (
              <TextAreaField
                label={p("ملاحظة", "Note")}
                maxLength={300}
                name="note"
                onChange={(event) => change({ note: event.target.value })}
                value={draft.note}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Button loading={saving} type="submit">
                {moving ? p("نقل الجلسة", "Move") : p("حجز الجلسة", "Plan it")}
              </Button>
              <Button onClick={onClose} variant="secondary">
                {p("رجوع", "Back")}
              </Button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
