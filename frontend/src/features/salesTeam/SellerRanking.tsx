import { LevelBar, Monogram } from "../../shared/ui/Shapes";
import { percentText } from "../targets/targetsShared";
import { countText, nameOf, type RankedSeller } from "./salesTeamShared";

// SALES-TEAM-01: where each seller stands by the share of their target, never an amount. Two with the same share stand on the
// same place.
type Props = {
  ranking: readonly RankedSeller[];
  /** The reader, whose line stands out. */
  me: string | undefined;
  isArabic: boolean;
};

export default function SellerRanking({ ranking, me, isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    <ol className="space-y-1">
      {ranking.map((one) => {
        const name = nameOf(one.person, isArabic);
        const mine = one.person.id === me;
        return (
          <li
            aria-current={mine ? "true" : undefined}
            className={`flex items-center gap-3 rounded-2xl p-2 ${mine ? "bg-slate-100 font-bold" : ""}`}
            key={one.person.id}
          >
            <span className="w-6 shrink-0 text-center font-black tabular-nums">
              {countText(one.rank, isArabic)}
            </span>
            <span className="person-name min-w-0 flex-1">
              <Monogram id={one.person.id} name={name} />
              <span className="truncate">
                {name}
                {mine && p(" (أنت)", " (you)")}
              </span>
            </span>
            <span className="w-28 shrink-0 text-sm tabular-nums">
              {percentText(one.percent, isArabic)}
              {one.reached && (
                <span className="block text-xs font-normal text-slate-500">
                  {p("تحقق الهدف", "Target reached")}
                </span>
              )}
              <LevelBar kind="compare" max={100} value={one.percent} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
