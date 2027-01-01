import { ChartKey, PartsBar } from "../../shared/ui/Charts";
import { Panel } from "../../shared/ui/Primitives";
import { StatusBadge } from "../../shared/ui/Controls";
import { money, say } from "../targets/targetsShared";
import {
  KINDS,
  KIND_KEYS,
  REASONS,
  STATES,
  STATE_KEYS,
  rateWords,
  type CommissionTotals,
  type NoPayslipReason,
  type RatesView,
} from "./commissionsShared";

// COMM-01: a month's commissions large: the reader's own, or the whole branch's. The sum, what it comes from, and how much
// of it is on a payslip already.
type Props = {
  title: string;
  totals: CommissionTotals[];
  /** Shown with nothing earned, so a month of zero is told and not left out. */
  currency: string;
  waitingFor?: NoPayslipReason | null;
  /** Null hides the line. */
  rates?: RatesView | null;
  kinds: boolean;
  states: boolean;
  isArabic: boolean;
};

export default function CommissionPanel({
  title,
  totals,
  currency,
  waitingFor = null,
  rates = null,
  kinds,
  states,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const words = rates ? rateWords(rates, isArabic) : [];
  return (
    <Panel>
      <section aria-label={title} className="space-y-4">
        <h2 className="text-lg font-black">{title}</h2>
        {totals.length === 0 && (
          <p className="text-2xl font-black tabular-nums">
            <bdi>{money("0.00", currency, isArabic)}</bdi>
          </p>
        )}
        {totals.map((one) => {
          const earned = KIND_KEYS.filter(
            (kind) => Number(one.kinds[kind]) !== 0,
          );
          const standing = STATE_KEYS.filter(
            (state) => Number(one.states[state]) !== 0,
          );
          return (
            <div className="space-y-3" key={one.currency}>
              <p className="text-2xl font-black tabular-nums">
                <bdi>{money(one.total, one.currency, isArabic)}</bdi>
              </p>
              {kinds && earned.length > 0 && (
                <div className="space-y-2">
                  <PartsBar
                    values={KIND_KEYS.map((kind) => Number(one.kinds[kind]))}
                  />
                  <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    {KIND_KEYS.map(
                      (kind, index) =>
                        earned.includes(kind) && (
                          <li className="flex items-center gap-2" key={kind}>
                            <ChartKey index={index} />
                            <span className="text-slate-500">
                              {say(KINDS[kind], isArabic)}
                            </span>
                            <bdi className="font-bold tabular-nums">
                              {money(one.kinds[kind], one.currency, isArabic)}
                            </bdi>
                          </li>
                        ),
                    )}
                  </ul>
                </div>
              )}
              {states && standing.length > 0 && (
                <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  {standing.map((state) => (
                    <li className="flex items-center gap-2" key={state}>
                      <StatusBadge
                        status={STATES[state].key}
                        tone={STATES[state].tone}
                      >
                        {say(STATES[state], isArabic)}
                      </StatusBadge>
                      <bdi className="font-bold tabular-nums">
                        {money(one.states[state], one.currency, isArabic)}
                      </bdi>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        {waitingFor && (
          <p className="text-sm text-slate-600">
            {say(REASONS[waitingFor], isArabic)}
          </p>
        )}
        {words.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-xs text-slate-500">
              {p("النسب في هذا الشهر", "The rates of this month")}
            </h3>
            <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
              {words.map((one) => (
                <li key={one.key}>{one.text}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </Panel>
  );
}
