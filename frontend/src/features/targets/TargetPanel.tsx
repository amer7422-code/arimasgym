import { StatusBadge } from "../../shared/ui/Controls";
import { ChartKey, PartsBar } from "../../shared/ui/Charts";
import { Panel } from "../../shared/ui/Primitives";
import { ProgressRing } from "../../shared/ui/Shapes";
import {
  BONUS_STATES,
  COUNTS,
  PARTS,
  daysText,
  money,
  percentText,
  progressSentence,
  say,
  statusWords,
  targetBonusText,
  type TargetRow,
} from "./targetsShared";

// TARGETS-01: one target large: the branch's, or the reader's own. The ring, what was sold, what is left, and what each
// day left has to bring.
type Props = {
  row: TargetRow;
  title: string;
  daysLeft: number;
  /** Compare with an even pace over the month. */
  pace: boolean;
  /** Subscriptions, shop and services apart. */
  parts: boolean;
  isArabic: boolean;
};

export default function TargetPanel({
  row,
  title,
  daysLeft,
  pace,
  parts,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const cash = (amount: string) => money(amount, row.currency, isArabic);
  const { target, progress, sold, bonus } = row;
  const words = progress && statusWords(progress.status, pace);
  const running = daysLeft > 0 && progress?.status !== "NOT_STARTED";

  const figures = [
    ...(target ? [{ label: p("الهدف", "Target"), value: cash(target.amount) }] : []),
    {
      label: target ? p("المحقق", "Sold so far") : p("المبيعات", "Sales"),
      value: cash(sold.counted),
    },
    ...(progress && progress.status !== "REACHED"
      ? [{ label: p("المتبقي", "Still to sell"), value: cash(progress.remaining) }]
      : []),
    ...(pace && progress?.perDay && running
      ? [
          {
            label: p("المطلوب كل يوم", "Needed each day"),
            value: cash(progress.perDay),
          },
        ]
      : []),
    ...(target?.bonus
      ? [
          {
            label: p("مكافأة تحقيق الهدف", "Bonus for reaching it"),
            value: targetBonusText(row, isArabic),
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
              label={progressSentence(row, isArabic) ?? title}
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
                    say(COUNTS[target.counts], isArabic),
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
              </dd>
            </div>
          ))}
        </dl>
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
        {pace && progress?.status === "BEHIND" && (
          <p className="text-sm text-slate-600">
            {p(
              `لو توزعت المبيعات بالتساوي على أيام الشهر لبلغت ${cash(progress.expected)} حتى أمس.`,
              `Spread evenly over the month, sales would have been ${cash(progress.expected)} by yesterday.`,
            )}
          </p>
        )}
        {parts && (
          <div className="space-y-2">
            <PartsBar
              values={PARTS.map(({ key }) => Number(sold[key].amount))}
            />
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {PARTS.map((part, index) => (
                <li className="flex items-center gap-2" key={part.key}>
                  <ChartKey index={index} />
                  <span className="text-slate-500">{say(part, isArabic)}</span>
                  <bdi className="font-bold tabular-nums">
                    {cash(sold[part.key].amount)}
                  </bdi>
                </li>
              ))}
            </ul>
          </div>
        )}
        {sold.others.length > 0 && (
          <p className="text-xs text-slate-500">
            {p("مبيعات بعملة أخرى لا تدخل في الهدف: ", "Sales in another currency, not in the target: ")}
            <bdi>
              {sold.others
                .map((one) => money(one.amount, one.currency, isArabic))
                .join(isArabic ? "، " : ", ")}
            </bdi>
          </p>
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
