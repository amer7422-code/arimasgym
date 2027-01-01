import { useState } from "react";
import { apiRequest } from "../../api/client";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
} from "../../shared/ui/Primitives";
import { ContactChannelMark, LevelBar, Monogram } from "../../shared/ui/Shapes";
import { Layers3 } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { branchWords } from "../targets/targetsShared";
import SequenceForm from "./SequenceForm";
import {
  AUDIENCES,
  CHANNELS,
  afterText,
  countText,
  followUpError,
  momentText,
  say,
  type Run,
  type Runs,
  type Sequence,
  type Sequences,
  type Templates,
} from "./followUpShared";
import { useLoaded } from "./useLoaded";

// FOLLOW-UP-01: the steps of follow-up as the club wrote them, and who is going through them now.

type Props = {
  isArabic: boolean;
  branchId: string;
  /** Whoever works on follow-ups sees who is going through the steps, and can stop them. */
  works: boolean;
  /** Whoever writes the steps sees the ones that are off, and every branch's. */
  manages: boolean;
};

export default function StepsTab({
  isArabic,
  branchId,
  works,
  manages,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { data, error, reload } = useLoaded<Sequences>(
    `/follow-up/sequences${manages ? "" : query({ branchId })}`,
    isArabic,
    p("تعذر تحميل الخطوات.", "Could not load the steps."),
  );
  const texts = useLoaded<Templates>(
    "/follow-up/templates",
    isArabic,
    p("تعذر تحميل النصوص.", "Could not load the texts."),
  );
  const people = useLoaded<Runs>(
    works ? `/follow-up/runs${query({ branchId })}` : null,
    isArabic,
    p(
      "تعذر تحميل من يسير في الخطوات.",
      "Could not load who is going through the steps.",
    ),
  );
  const [writing, setWriting] = useState<Sequence | "new" | null>(null);
  const manage = data?.actions.manage ?? false;
  const sequences = data?.sequences ?? [];
  const textOf = new Map(
    (texts.data?.templates ?? []).map((one) => [one.id, one.title]),
  );

  async function attempt(work: () => Promise<unknown>, failed: string) {
    try {
      await work();
      await Promise.all([reload(), people.reload()]);
    } catch (reason) {
      notify(followUpError(reason, isArabic, failed), { tone: "error" });
    }
  }

  async function remove(sequence: Sequence) {
    const sure = await askConfirm({
      title: p(`حذف «${sequence.name}»؟`, `Delete "${sequence.name}"?`),
      message: p(
        "لا يمكن استرجاعها. إن سار فيها أحد من قبل فأوقفها بدلاً من حذفها.",
        "They cannot be brought back. If anybody has gone through them, switch them off instead.",
      ),
      tone: "danger",
      confirmLabel: p("حذف", "Delete"),
    });
    if (sure)
      await attempt(
        () =>
          apiRequest(`/follow-up/sequences/${sequence.id}`, {
            method: "DELETE",
          }),
        p("تعذر حذف الخطوات.", "Could not delete the steps."),
      );
  }

  async function stop(run: Run) {
    const sure = await askConfirm({
      title: p(
        `إيقاف الخطوات مع ${run.person.name}؟`,
        `Stop the steps with ${run.person.name}?`,
      ),
      message: p(
        "لن تُفتح الخطوات الباقية. المتابعة المفتوحة الآن تبقى.",
        "The steps that are left will not open. The follow-up that is open now stays.",
      ),
      confirmLabel: p("إيقاف", "Stop"),
    });
    if (sure)
      await attempt(
        () => apiRequest(`/follow-up/runs/${run.id}/stop`, { method: "POST" }),
        p("تعذر إيقاف الخطوات.", "Could not stop the steps."),
      );
  }

  const card = (sequence: Sequence) => (
    <li
      className="flex flex-col gap-3 rounded-ui-card border border-border-default bg-surface p-4"
      key={sequence.id}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-slate-950">{sequence.name}</h3>
          <p className="mt-1 text-xs text-slate-500">
            {say(AUDIENCES[sequence.audience], isArabic)} ·{" "}
            {sequence.branchName
              ? branchWords(sequence.branchName, isArabic)
              : p("كل الفروع", "Every branch")}
            {sequence.starts === "NEW_LEAD" &&
              ` · ${p("تبدأ وحدها للاستفسار الجديد", "start by themselves for a new enquiry")}`}
          </p>
        </div>
        <StatusBadge
          status={sequence.isActive ? "ACTIVE" : "INACTIVE"}
          tone={sequence.isActive ? "success" : "neutral"}
        >
          {sequence.isActive ? p("مشغّلة", "On") : p("موقوفة", "Off")}
        </StatusBadge>
      </div>
      <ol className="space-y-2 text-sm">
        {sequence.steps.map((step, index) => (
          <li
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
            key={index}
          >
            <span className="min-w-24 font-semibold text-slate-800">
              {afterText(step.afterDays, isArabic)}
            </span>
            <ContactChannelMark
              channel={step.channel}
              name={say(CHANNELS[step.channel], isArabic)}
            />
            {step.templateId && textOf.has(step.templateId) && (
              <span className="text-slate-500">
                {textOf.get(step.templateId)}
              </span>
            )}
            {step.note && (
              <span className="basis-full text-slate-600">{step.note}</span>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-auto text-xs text-slate-500">
        {sequence.running === 0
          ? p("لا أحد فيها الآن", "Nobody is in them now")
          : p(
              `فيها الآن: ${countText(sequence.running, true)}`,
              `In them now: ${sequence.running}`,
            )}
      </p>
      {manage && (
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => setWriting(sequence)}
            size="sm"
            variant="secondary"
          >
            {p("تعديل", "Edit")}
            <span className="sr-only">{sequence.name}</span>
          </Button>
          <Button
            onClick={() => void remove(sequence)}
            size="sm"
            variant="tertiary"
          >
            {p("حذف", "Delete")}
            <span className="sr-only">{sequence.name}</span>
          </Button>
        </div>
      )}
    </li>
  );

  const columns: DataTableColumn<Run>[] = [
    {
      key: "person",
      header: p("الشخص", "Person"),
      cell: (run) => (
        <span className="person-name">
          <Monogram id={run.person.id} name={run.person.name} />
          {run.kind === "MEMBER" ? (
            <a
              className="font-bold text-indigo-700 underline"
              href={`#/members/${encodeURIComponent(run.person.id)}`}
            >
              {run.person.name}
            </a>
          ) : (
            <span className="font-bold">{run.person.name}</span>
          )}
        </span>
      ),
      sortValue: (run) => run.person.name,
    },
    {
      key: "sequence",
      header: p("الخطوات", "Steps"),
      cell: (run) => run.sequence.name,
      sortValue: (run) => run.sequence.name,
    },
    {
      key: "step",
      header: p("وصل إلى", "Reached"),
      cell: (run) => (
        <span className="grid gap-1">
          {p(
            `الخطوة ${countText(run.step, true)} من ${countText(run.steps, true)}`,
            `Step ${run.step} of ${run.steps}`,
          )}
          <LevelBar kind="compare" max={run.steps} value={run.step - 1} />
        </span>
      ),
      sortValue: (run) => run.step / run.steps,
    },
    {
      key: "due",
      header: p("موعد الخطوة", "The step is due"),
      cell: (run) => (run.dueAt ? momentText(run.dueAt, isArabic) : "—"),
      sortValue: (run) => run.dueAt,
    },
    {
      key: "staff",
      header: p("الموظف", "Staff member"),
      cell: (run) => run.assignedTo?.name ?? p("بلا موظف", "Nobody"),
      sortValue: (run) => run.assignedTo?.name,
    },
    {
      key: "actions",
      header: p("الإجراء", "Action"),
      cell: (run) => (
        <Button onClick={() => void stop(run)} size="sm" variant="tertiary">
          {p("إيقاف", "Stop")}
          <span className="sr-only">{run.person.name}</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-slate-600">
          {p(
            "كل خطوة تفتح متابعة للموظف في يومها، وتسجيل نتيجتها يفتح التالية. تتوقف وحدها عندما يشترك الشخص.",
            "Each step opens a follow-up for the staff member on its day, and recording what came of it opens the next. They stop by themselves once the person subscribes.",
          )}
        </p>
        {manage && sequences.length > 0 && (
          <Button onClick={() => setWriting("new")}>
            {p("خطوات جديدة", "New steps")}
          </Button>
        )}
      </div>
      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void reload()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Retry")}
            </Button>
          }
          message={error}
        />
      )}
      {!data && !error && (
        <LoadingState label={p("جارٍ تحميل الخطوات…", "Loading the steps…")} />
      )}
      {data && sequences.length === 0 && (
        <EmptyState
          action={
            manage ? (
              <Button onClick={() => setWriting("new")}>
                {p("كتابة الخطوات الأولى", "Write the first steps")}
              </Button>
            ) : undefined
          }
          description={
            manage
              ? p(
                  "مثال: اتصال في اليوم نفسه، ثم واتساب بعد يومين، ثم اتصال بعد خمسة أيام.",
                  "For example: a call the same day, WhatsApp after two days, then a call after five.",
                )
              : p(
                  "يكتبها صاحب النادي أو من يأذن له.",
                  "The club's owner, or whoever they allow, writes them.",
                )
          }
          icon={<Layers3 className="h-6 w-6" />}
          title={p("لا خطوات متابعة بعد", "No follow-up steps yet")}
        />
      )}
      {sequences.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">{sequences.map(card)}</ul>
      )}
      {works && sequences.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-extrabold text-slate-900">
            {p("من في الخطوات الآن", "Who is in the steps now")}
          </h2>
          {people.error && <InlineAlert message={people.error} />}
          {people.data && (
            <DataTable
              columns={columns}
              empty={
                <p className="py-8 text-center text-sm text-slate-500">
                  {p(
                    "لا أحد الآن. ابدأ الخطوات من نافذة التواصل مع العميل أو من ملف العضو.",
                    "Nobody now. Start the steps when contacting a lead, or in a member's file.",
                  )}
                </p>
              }
              isArabic={isArabic}
              label={p("من في الخطوات الآن", "Who is in the steps now")}
              rowKey={(run) => run.id}
              rows={people.data.runs}
            />
          )}
        </section>
      )}
      {writing && (
        <SequenceForm
          isArabic={isArabic}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            void reload();
          }}
          sequence={writing === "new" ? null : writing}
          templates={texts.data?.templates ?? []}
        />
      )}
    </div>
  );
}
