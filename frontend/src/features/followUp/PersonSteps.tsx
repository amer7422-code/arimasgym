import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, SelectField } from "../../shared/ui/Controls";
import { InlineAlert } from "../../shared/ui/Primitives";
import { ContactChannelMark, LevelBar } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import {
  CHANNELS,
  countText,
  followUpError,
  momentText,
  say,
  type Run,
  type Runs,
  type Sequence,
  type Sequences,
} from "./followUpShared";

// FOLLOW-UP-01: the steps one lead or one member is going through, or the steps that can be started for them. Shown in the
// window that records a contact with a lead, and in the member's file.

type Props = {
  isArabic: boolean;
  branchId: string;
  person: { kind: "LEAD" | "MEMBER"; id: string; name: string };
  /** The steps the person is going through, or null. */
  onRun?: (run: Run | null) => void;
  /** After a start or a stop, which moves the person's next follow-up. */
  onChanged: () => void;
  /** Goes up when something else changed the steps, such as a recorded contact. */
  version?: number;
};

export default function PersonSteps({
  isArabic,
  branchId,
  person,
  onRun,
  onChanged,
  version = 0,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const layout = useScreenLayout("followUp");
  const shown = isShown(layout, "buttons", "startSteps");
  const [run, setRun] = useState<Run | null>(null);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { kind, id } = person;
  const who = kind === "LEAD" ? { leadId: id } : { memberId: id };

  const load = useCallback(async () => {
    const one = kind === "LEAD" ? { leadId: id } : { memberId: id };
    const [runs, all] = await Promise.all([
      apiRequest<Partial<Runs>>(
        `/follow-up/runs${query({ branchId, ...one })}`,
      ),
      apiRequest<Partial<Sequences>>(
        `/follow-up/sequences${query({ branchId })}`,
      ),
    ]);
    const running =
      (runs.runs ?? []).find((found) => found.status === "RUNNING") ?? null;
    return {
      running,
      usable: (all.sequences ?? []).filter((found) => found.audience === kind),
    };
  }, [branchId, kind, id]);

  const show = useCallback(
    (loaded: { running: Run | null; usable: Sequence[] }) => {
      setRun(loaded.running);
      setSequences(loaded.usable);
      onRun?.(loaded.running);
    },
    [onRun],
  );

  // Without an answer the person's file works as before, with no steps to show.
  useEffect(() => {
    let active = true;
    load()
      .then((loaded) => {
        if (active) show(loaded);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [load, show, version]);

  async function change(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      notify(done, { tone: "success" });
      show(await load());
      onChanged();
    } catch (reason) {
      setError(
        followUpError(
          reason,
          isArabic,
          p("تعذر تغيير الخطوات.", "Could not change the steps."),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function stop(running: Run) {
    const sure = await askConfirm({
      title: p(
        `إيقاف خطوات «${running.sequence.name}»؟`,
        `Stop the steps "${running.sequence.name}"?`,
      ),
      message: p(
        "لن تُفتح الخطوات الباقية. المتابعة المفتوحة الآن تبقى عليك.",
        "The steps that are left will not open. The follow-up that is open now stays yours to do.",
      ),
      confirmLabel: p("إيقاف", "Stop"),
    });
    if (!sure) return;
    await change(
      () =>
        apiRequest(`/follow-up/runs/${running.id}/stop`, { method: "POST" }),
      p("أُوقفت الخطوات.", "The steps were stopped."),
    );
  }

  if (!run && (!shown || sequences.length === 0)) return null;
  return (
    <div className="space-y-3 rounded-ui-card border border-border-default bg-surface-muted p-4">
      {run ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-slate-900">
                {run.sequence.name}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                <span>
                  {p(
                    `الخطوة ${countText(run.step, true)} من ${countText(run.steps, true)}`,
                    `Step ${run.step} of ${run.steps}`,
                  )}
                </span>
                {run.channel && (
                  <ContactChannelMark
                    channel={run.channel}
                    name={say(CHANNELS[run.channel], isArabic)}
                  />
                )}
                {run.dueAt && <span>{momentText(run.dueAt, isArabic)}</span>}
              </p>
              {run.note && <p className="text-sm text-slate-600">{run.note}</p>}
            </div>
            {shown && (
              <Button
                loading={busy}
                onClick={() => void stop(run)}
                size="sm"
                variant="secondary"
              >
                {p("إيقاف الخطوات", "Stop the steps")}
              </Button>
            )}
          </div>
          <LevelBar kind="compare" max={run.steps} value={run.step - 1} />
        </>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <SelectField
              label={p("خطوات المتابعة", "Follow-up steps")}
              onChange={(event) => setChosen(event.target.value)}
              value={chosen}
            >
              <option value="">{p("اختر الخطوات", "Choose the steps")}</option>
              {sequences.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </SelectField>
          </div>
          <Button
            disabled={!chosen}
            loading={busy}
            onClick={() =>
              void change(
                () =>
                  apiRequest("/follow-up/runs", {
                    method: "POST",
                    body: { sequenceId: chosen, ...who },
                  }),
                p("بدأت الخطوات.", "The steps have started."),
              )
            }
            variant="secondary"
          >
            {p("بدء الخطوات", "Start the steps")}
            <span className="sr-only">{person.name}</span>
          </Button>
        </div>
      )}
      {error && <InlineAlert message={error} />}
    </div>
  );
}
