import { StatusBadge } from "../../shared/ui/Controls";
import { Panel } from "../../shared/ui/Primitives";
import { ProgressRing } from "../../shared/ui/Shapes";
import {
  BONUS_STATES,
  daysText,
  percentText,
  say,
  statusWords,
} from "../targets/targetsShared";
import {
  bonusText,
  countText,
  goalText,
  renewalText,
  sessionsText,
  trainerSentence,
  type TrainerTargetRow,
} from "./trainerTargetsShared";

// TRN-TARGETS-01: one trainer's own month, large: the ring, the sessions, the renewals, and where the bonus stands.
type Props = {
  row: TrainerTargetRow;
  title: string;
  daysLeft: number;
  /** Compare with an even pace over the month. */
  pace: boolean;
  isArabic: boolean;
};

export default function TrainerTargetPanel({
  row,
  title,
  daysLeft,
  pace,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { target, progress, done, bonus } = row;
  const words = progress && statusWords(progress.status, pace);
  const running = daysLeft > 0 && progress?.status !== "NOT_STARTED";
  const figures = [
    {
      label: p("جلسات تمت", "Sessions done"),
      value: countText(done.sessions, isArabic),
      note: target
        ? p(
            `من ${countText(target.sessions, true)}`,
            `of ${countText(target.sessions, false)}`,
          )
        : undefined,
    },
    ...(progress && progress.remaining > 0
      ? [
          {
            label: p("جلسات متبقية", "Sessions left"),
            value: countText(progress.remaining, isArabic),
            note:
              pace && running && progress.perDay !== null
                ? p(
                    `${countText(progress.perDay, true)} كل يوم`,
                    `${countText(progress.perDay, false)} each day`,
                  )
                : undefined,
          },
        ]
      : []),
    ...(target && target.renewalPercent !== null
      ? [
          {
            label: p("تجديد الأعضاء", "Members renewed"),
            value:
              done.renewalShare === null
                ? "—"
                : percentText(done.renewalShare, isArabic),
            note: renewalText(done, isArabic),
          },
        ]
      : []),
    ...(target?.bonus
      ? [
          {
            label: p("المكافأة", "Bonus"),
            value: bonusText(row, isArabic),
            note: undefined,
          },
        ]
      : []),
  ];

  return (
    <Panel>
      <section aria-label={title} className="space-y-4">
        <div className="flex items-center gap-4">
          {progress && words && (
            <ProgressRing
              centre={percentText(progress.percent, isArabic)}
              label={trainerSentence(row, isArabic) ?? title}
              max={100}
              tone={words.ring}
              value={progress.percent}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h2 className="text-lg font-black">{title}</h2>
              {words && (
                <StatusBadge status={words.key} tone={words.tone}>
                  {say(words, isArabic)}
                </StatusBadge>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {target
                ? [
                    goalText(target, isArabic),
                    ...(running ? [daysText(daysLeft, isArabic)] : []),
                  ].join(" · ")
                : p("لا هدف لهذا الشهر.", "No target for this month.")}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {figures.map((figure) => (
            <div key={figure.label}>
              <dt className="text-xs text-slate-500">{figure.label}</dt>
              <dd className="mt-1 text-lg font-black tabular-nums">
                <bdi>{figure.value}</bdi>
                {figure.note && (
                  <span className="block text-xs font-normal text-slate-500">
                    {figure.note}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {pace && progress?.status === "BEHIND" && (
          <p className="text-sm text-slate-600">
            {done.sessions < progress.expected
              ? p(
                  `لو توزعت الجلسات بالتساوي على أيام الشهر لبلغت ${sessionsText(progress.expected, true)} حتى أمس.`,
                  `Spread evenly over the month, there would have been ${sessionsText(progress.expected, false)} by yesterday.`,
                )
              : p(
                  "الجلسات كما خُطط لها، ونسبة التجديد أقل من الهدف.",
                  "The sessions are on track; fewer members renewed than the target asks.",
                )}
          </p>
        )}
        {bonus && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge
              status={BONUS_STATES[bonus.state].key}
              tone={BONUS_STATES[bonus.state].tone}
            >
              {p("المكافأة: ", "Bonus: ")}
              {say(BONUS_STATES[bonus.state], isArabic)}
            </StatusBadge>
            {bonus.noEmployeeFile && (
              <span className="text-slate-500">
                {p(
                  "لا يوجد ملف موظف، فلا يشمله كشف الرواتب.",
                  "There is no employee file, so payroll does not pay it.",
                )}
              </span>
            )}
          </div>
        )}
        {target?.note && (
          <p className="rounded-2xl bg-slate-50 p-3 text-sm" dir="auto">
            {target.note}
          </p>
        )}
      </section>
    </Panel>
  );
}
