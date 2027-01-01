import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { BackArrow } from "../../shared/ui/DirectionIcons";
import { KpiRatingStars } from "../../shared/ui/KpiStatCards";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { send, stepKeys } from "../inventory/inventoryShared";
import LinkedTasks from "../tasks/LinkedTasks";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  KINDS,
  KIND_KEYS,
  STATUSES,
  dayText,
  eventText,
  feedbackError,
  fromWhom,
  momentText,
  numberText,
  say,
  type Category,
  type Feedback,
  type Kind,
  type Priority,
  type StaffChoice,
} from "./feedbackShared";

// CARE-01: one complaint or suggestion: what was said, who handles it, how it was answered and everything that happened
// to it. The server says what the reader may do with it now (can), and the buttons follow that.
type Props = {
  caseId: string;
  staff: readonly StaffChoice[];
  layout: ScreenLayout;
  isArabic: boolean;
  onBack: () => void;
  /** Something changed, so the list and the figures read again. */
  onChanged: () => void;
};
type Closing = "RESOLVED" | "DECLINED";

export default function FeedbackCase({
  caseId,
  staff,
  layout,
  isArabic,
  onBack,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [row, setRow] = useState<Feedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState<Closing | null>(null);
  const [rating, setRating] = useState(false);

  const load = useCallback(async () => {
    try {
      setRow(
        await apiRequest<Feedback>(`/feedback/${encodeURIComponent(caseId)}`),
      );
      setError(null);
    } catch (reason) {
      setError(
        feedbackError(
          reason,
          isArabic,
          isArabic ? "تعذر فتح الملاحظة." : "Could not open the case.",
        ),
      );
    }
  }, [caseId, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  function changed(next: Feedback, words: string) {
    setRow(next);
    notify(words, { tone: "success" });
    onChanged();
  }

  async function setStatus(status: "IN_PROGRESS", note: string | null) {
    setBusy(true);
    try {
      changed(
        await apiRequest<Feedback>(
          `/feedback/${encodeURIComponent(caseId)}/status`,
          { method: "POST", body: { status, note } },
        ),
        p("بدأت المتابعة.", "In progress."),
      );
    } catch (reason) {
      notify(
        feedbackError(
          reason,
          isArabic,
          p("تعذر تغيير الحالة.", "Could not change the status."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }

  async function reopen() {
    const why = await askText({
      title: p("إعادة فتح الملاحظة؟", "Reopen the case?"),
      message: p(
        "يبقى الرد السابق والتقييم في السجل، وتعود إلى قائمة المتابعة.",
        "The earlier answer and rating stay in the history, and it goes back to the open list.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      confirmLabel: p("إعادة الفتح", "Reopen"),
    });
    if (why?.trim()) await setStatus("IN_PROGRESS", why.trim());
  }

  const back = (
    <Button onClick={onBack} variant="secondary">
      <BackArrow />
      {p("كل الملاحظات", "All cases")}
    </Button>
  );
  if (error)
    return (
      <div className="space-y-4">
        {back}
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      </div>
    );
  if (!row)
    return (
      <div className="space-y-4">
        {back}
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {back}
        <div className="flex flex-wrap gap-2">
          {row.can.work && row.status === "NEW" && (
            <Button
              loading={busy}
              onClick={() => void setStatus("IN_PROGRESS", null)}
              variant="secondary"
            >
              {p("بدء المتابعة", "Start work")}
            </Button>
          )}
          {row.can.work && (
            <>
              <Button
                onClick={() => setClosing("DECLINED")}
                variant="secondary"
              >
                {p("الاعتذار عنها", "Decline")}
              </Button>
              <Button onClick={() => setClosing("RESOLVED")}>
                {p("تم حلها", "Mark as resolved")}
              </Button>
            </>
          )}
          {row.can.rate && isShown(layout, "buttons", "rate") && (
            <Button onClick={() => setRating(true)} variant="secondary">
              {p("تسجيل رأي صاحبها", "Record their rating")}
            </Button>
          )}
          {row.can.reopen && isShown(layout, "buttons", "reopen") && (
            <Button
              loading={busy}
              onClick={() => void reopen()}
              variant="secondary"
            >
              {p("إعادة الفتح", "Reopen")}
            </Button>
          )}
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-extrabold">
            {say(KINDS[row.kind], isArabic)} #{row.feedbackNo}
          </h2>
          <StatusBadge status={row.status} tone={STATUSES[row.status].tone}>
            {say(STATUSES[row.status], isArabic)}
          </StatusBadge>
          {row.priority === "URGENT" && (
            <StatusBadge status="URGENT" tone="danger">{p("عاجلة", "Urgent")}</StatusBadge>
          )}
          {row.overdue && (
            <StatusBadge tone="danger">
              {p("تأخر الرد", "Past its day")}
            </StatusBadge>
          )}
        </div>
        <p className="text-sm text-slate-500">
          {say(CATEGORIES[row.category], isArabic)} · {row.branchName} ·{" "}
          {momentText(row.createdAt, isArabic)}
        </p>
        <p className="whitespace-pre-line" dir="auto">
          {row.details}
        </p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Fact label={p("من", "From")}>
            {row.member ? (
              <a
                className="font-bold text-indigo-700 underline"
                href={`#/members/${encodeURIComponent(row.member.id)}`}
              >
                {row.member.fullName} #{row.member.memberNo}
              </a>
            ) : (
              <>
                {fromWhom(row, isArabic)}
                {row.contactPhone && (
                  <span className="ms-2">
                    <bdi dir="ltr">{row.contactPhone}</bdi>
                  </span>
                )}
              </>
            )}
          </Fact>
          <Fact label={p("سجّلها", "Recorded by")}>
            {row.source === "MEMBER_APP"
              ? p("العضو من التطبيق", "The member, in the app")
              : (row.createdBy?.name ?? p("موظف", "A staff member"))}
          </Fact>
          <Fact label={p("المسؤول عن المتابعة", "Who handles it")}>
            {row.assignedTo?.name ?? p("لم يُحدد", "Not chosen yet")}
          </Fact>
          <Fact label={p("موعد الرد", "Answer by")}>
            {dayText(row.dueOn, isArabic)}
          </Fact>
          {row.aboutStaff && (
            <Fact label={p("الموظف المعني", "Staff member concerned")}>
              {row.aboutStaff.name ?? "—"}
            </Fact>
          )}
        </dl>
        {row.resolution && (
          <div className="rounded-2xl bg-slate-50 p-3 text-sm">
            <p className="font-bold">{p("الرد", "The answer")}</p>
            <p className="mt-1 whitespace-pre-line" dir="auto">
              {row.resolution}
            </p>
            {row.closedAt && (
              <p className="mt-2 text-xs text-slate-500">
                {row.closedBy?.name ?? p("موظف", "A staff member")} ·{" "}
                {momentText(row.closedAt, isArabic)}
              </p>
            )}
          </div>
        )}
        {row.rating !== null && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <KpiRatingStars
              label={p(
                `تقييم الرد ${numberText(row.rating, isArabic)} من ${numberText(5, isArabic)}`,
                `The answer was rated ${row.rating} of 5`,
              )}
              value={row.rating}
            />
            {row.ratingNote && <span dir="auto">{row.ratingNote}</span>}
          </div>
        )}
      </Panel>

      {row.can.manage && (
        <FollowUp
          isArabic={isArabic}
          // Written anew when one of its own answers changed, so a note added below leaves the form as it is.
          key={[
            row.kind,
            row.category,
            row.priority,
            row.dueOn,
            row.aboutStaff?.id,
            row.assignedTo?.id,
          ].join()}
          layout={layout}
          onSaved={(next) => changed(next, p("حُفظت.", "Saved."))}
          row={row}
          staff={staff}
        />
      )}

      {/* TASKS-01: the team's tasks on this case; shows nothing without one of their permissions. */}
      <LinkedTasks
        about={{ feedback: { id: row.id, feedbackNo: row.feedbackNo } }}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        isArabic={isArabic}
      />

      <Panel className="space-y-3">
        <h2 className="font-bold">{p("ما حدث", "What happened")}</h2>
        <ol className="space-y-3">
          {row.events.map((event) => (
            <li
              className="border-s-2 border-slate-200 ps-3 text-sm"
              key={event.id}
            >
              <p className="font-bold">{eventText(event, isArabic)}</p>
              {event.body && event.type !== "EDITED" && (
                <p className="whitespace-pre-line" dir="auto">
                  {event.body}
                </p>
              )}
              <p className="text-xs text-slate-500">
                {event.author
                  ? (event.author.name ?? p("موظف", "A staff member"))
                  : p("العضو من التطبيق", "The member, in the app")}{" "}
                · {momentText(event.createdAt, isArabic)}
              </p>
            </li>
          ))}
        </ol>
        {row.can.note && (
          <NoteForm
            caseId={row.id}
            isArabic={isArabic}
            onSaved={(next) =>
              changed(next, p("أُضيف التعليق.", "Note added."))
            }
          />
        )}
      </Panel>

      {closing && (
        <CloseModal
          caseId={row.id}
          isArabic={isArabic}
          onClose={() => setClosing(null)}
          onSaved={(next) => {
            setClosing(null);
            changed(next, p("أُغلقت مع الرد.", "Closed with the answer."));
          }}
          status={closing}
        />
      )}
      {rating && (
        <RateModal
          caseId={row.id}
          isArabic={isArabic}
          onClose={() => setRating(false)}
          onSaved={(next) => {
            setRating(false);
            changed(next, p("حُفظ التقييم.", "Rating saved."));
          }}
        />
      )}
    </div>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** For feedback.manage: what it is about, how urgent, by when and who handles it. */
function FollowUp({
  row,
  staff,
  layout,
  isArabic,
  onSaved,
}: {
  row: Feedback;
  staff: readonly StaffChoice[];
  layout: ScreenLayout;
  isArabic: boolean;
  onSaved: (row: Feedback) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const start = {
    kind: row.kind,
    category: row.category,
    priority: row.priority,
    dueOn: row.dueOn ?? "",
    aboutUserId: row.aboutStaff?.id ?? "",
    assignedToId: row.assignedTo?.id ?? "",
  };
  const [draft, setDraft] = useState(start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = (next: Partial<typeof start>) =>
    setDraft((d) => ({ ...d, ...next }));
  const assigneeChanged = draft.assignedToId !== start.assignedToId;
  const restChanged = (
    ["kind", "category", "priority", "dueOn", "aboutUserId"] as const
  ).some((key) => draft[key] !== start[key]);

  async function save() {
    if (saving || (!assigneeChanged && !restChanged)) return;
    setSaving(true);
    setError(null);
    const path = `/feedback/${encodeURIComponent(row.id)}`;
    const assign = () =>
      apiRequest<Feedback>(`${path}/assign`, {
        method: "POST",
        body: { assignedToId: draft.assignedToId || null },
      });
    const edit = () =>
      apiRequest<Feedback>(path, {
        method: "PATCH",
        body: {
          kind: draft.kind,
          category: draft.category,
          priority: draft.priority,
          dueOn: draft.dueOn || null,
          aboutUserId: draft.aboutUserId || null,
        },
      });
    // The one it was about can be given it only after that is taken off; every other change goes the other way round.
    const steps =
      draft.assignedToId && draft.assignedToId === start.aboutUserId
        ? [restChanged && edit, assigneeChanged && assign]
        : [assigneeChanged && assign, restChanged && edit];
    let latest: Feedback | null = null;
    try {
      for (const step of steps) if (step) latest = await step();
    } catch (reason) {
      const words = feedbackError(
        reason,
        isArabic,
        p("تعذر الحفظ.", "Could not save."),
      );
      // The first step was saved and the form is written anew, so the refusal of the second shows outside it.
      if (latest) notify(words, { tone: "error" });
      else setError(words);
    } finally {
      setSaving(false);
    }
    if (latest) onSaved(latest);
  }

  // Someone who left the branch or lost the permission stays readable as the present choice.
  const choices = (current: Feedback["assignedTo"], list: StaffChoice[]) =>
    current && !list.some((one) => one.id === current.id)
      ? [
          { id: current.id, name: current.name ?? "—", canHandle: false },
          ...list,
        ]
      : list;
  const about = choices(
    row.aboutStaff,
    staff.filter((one) => one.id !== auth.user?.id),
  );
  const handlers = choices(
    row.assignedTo,
    staff.filter((one) => one.canHandle),
  ).filter((one) => one.id !== draft.aboutUserId);

  return (
    <Panel>
      <form
        aria-label={p("المتابعة", "Follow-up")}
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2 className="font-bold">{p("المتابعة", "Follow-up")}</h2>
        {error && <InlineAlert message={error} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fieldShown(layout, "assignee") && (
            <SelectField
              label={p("المسؤول عن المتابعة", "Who handles it")}
              name="assignee"
              onChange={(e) => write({ assignedToId: e.target.value })}
              value={draft.assignedToId}
            >
              <option value="">{p("لم يُحدد", "Not chosen yet")}</option>
              {handlers.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </SelectField>
          )}
          {fieldShown(layout, "dueOn") && (
            <TextField
              label={p("موعد الرد", "Answer by")}
              name="dueOn"
              onChange={(e) => write({ dueOn: e.target.value })}
              type="date"
              value={draft.dueOn}
            />
          )}
          <SelectField
            label={p("الأولوية", "Priority")}
            name="priority"
            onChange={(e) => write({ priority: e.target.value as Priority })}
            value={draft.priority}
          >
            <option value="NORMAL">{p("عادية", "Normal")}</option>
            <option value="URGENT">{p("عاجلة", "Urgent")}</option>
          </SelectField>
          <SelectField
            label={p("النوع", "Kind")}
            name="kind"
            onChange={(e) => write({ kind: e.target.value as Kind })}
            value={draft.kind}
          >
            {KIND_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(KINDS[key], isArabic)}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={p("عن ماذا", "What it is about")}
            name="category"
            onChange={(e) => write({ category: e.target.value as Category })}
            value={draft.category}
          >
            {CATEGORY_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(CATEGORIES[key], isArabic)}
              </option>
            ))}
          </SelectField>
          {fieldShown(layout, "aboutStaff") && (
            <SelectField
              helpText={p(
                "لا يرى الموظف هذه الملاحظة.",
                "They will not see this case.",
              )}
              label={p("الموظف المعني", "Staff member concerned")}
              name="aboutStaff"
              onChange={(e) => write({ aboutUserId: e.target.value })}
              value={draft.aboutUserId}
            >
              <option value="">{p("لا أحد", "Nobody")}</option>
              {about.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        <Button
          disabled={!assigneeChanged && !restChanged}
          loading={saving}
          type="submit"
          variant="secondary"
        >
          {p("حفظ المتابعة", "Save the follow-up")}
        </Button>
      </form>
    </Panel>
  );
}

function NoteForm({
  caseId,
  isArabic,
  onSaved,
}: {
  caseId: string;
  isArabic: boolean;
  onSaved: (row: Feedback) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor, setKeyFor] = useState(() => stepKeys());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const body = { note: note.trim() };
    if (body.note.length < 2 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const next = await send<Feedback>(
        `/feedback/${encodeURIComponent(caseId)}/notes`,
        body,
        keyFor("note", body),
      );
      setNote("");
      // The same words written again are a new note.
      setKeyFor(() => stepKeys());
      onSaved(next);
    } catch (reason) {
      setError(
        feedbackError(
          reason,
          isArabic,
          p("تعذرت إضافة التعليق.", "Could not add the note."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {error && <InlineAlert message={error} />}
      <TextAreaField
        helpText={p("يراه الموظفون فقط.", "Only the staff see it.")}
        label={p("تعليق جديد", "New note")}
        maxLength={2000}
        name="note"
        onChange={(e) => setNote(e.target.value)}
        value={note}
      />
      <Button
        disabled={note.trim().length < 2}
        loading={saving}
        type="submit"
        variant="secondary"
      >
        {p("إضافة التعليق", "Add the note")}
      </Button>
    </form>
  );
}

function CloseModal({
  caseId,
  status,
  isArabic,
  onClose,
  onSaved,
}: {
  caseId: string;
  status: Closing;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (row: Feedback) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setChecked(true);
    if (!note.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Feedback>(
          `/feedback/${encodeURIComponent(caseId)}/status`,
          { method: "POST", body: { status, note: note.trim() } },
        ),
      );
    } catch (reason) {
      setError(
        feedbackError(
          reason,
          isArabic,
          p("تعذر الإغلاق.", "Could not close the case."),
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
      title={
        status === "RESOLVED"
          ? p("كيف حُلّت؟", "How was it resolved?")
          : p("سبب الاعتذار", "Why is it declined?")
      }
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
        <TextAreaField
          error={
            checked && !note.trim()
              ? p("اكتب الرد.", "Write the answer.")
              : undefined
          }
          helpText={p(
            "اكتبه كما تقوله لصاحبها. ما كُتب من تطبيق العضو يظهر رده للعضو نفسه.",
            "Write it as you would tell them. A case written in the member app shows its answer to that member.",
          )}
          label={p("الرد", "The answer")}
          maxLength={2000}
          name="answer"
          onChange={(e) => setNote(e.target.value)}
          required
          value={note}
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الرد والإغلاق", "Save the answer and close")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RateModal({
  caseId,
  isArabic,
  onClose,
  onSaved,
}: {
  caseId: string;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (row: Feedback) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [score, setScore] = useState("");
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const words: [string, string][] = [
    ["5", p("٥: راضٍ جداً", "5: very satisfied")],
    ["4", p("٤: راضٍ", "4: satisfied")],
    ["3", p("٣: مقبول", "3: fair")],
    ["2", p("٢: غير راضٍ", "2: not satisfied")],
    ["1", p("١: غير راضٍ إطلاقاً", "1: not satisfied at all")],
  ];

  async function save() {
    setChecked(true);
    if (!score || saving) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Feedback>(
          `/feedback/${encodeURIComponent(caseId)}/rating`,
          {
            method: "POST",
            body: { rating: Number(score), note: note.trim() || null },
          },
        ),
      );
    } catch (reason) {
      setError(
        feedbackError(
          reason,
          isArabic,
          p("تعذر حفظ التقييم.", "Could not save the rating."),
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
      title={p("رأي صاحبها في الرد", "What they think of the answer")}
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
        <SelectField
          error={
            checked && !score
              ? p("اختر التقييم.", "Choose the rating.")
              : undefined
          }
          helpText={p(
            "يُسجّل مرة واحدة، كما قاله صاحبها.",
            "Recorded once, as they said it.",
          )}
          label={p("التقييم", "Rating")}
          name="rating"
          onChange={(e) => setScore(e.target.value)}
          required
          value={score}
        >
          <option value="">{p("اختر", "Choose")}</option>
          {words.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label={p("ما قاله", "What they said")}
          maxLength={500}
          name="ratingNote"
          onChange={(e) => setNote(e.target.value)}
          value={note}
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ التقييم", "Save the rating")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
