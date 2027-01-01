import { LevelBar, Monogram } from "../../shared/ui/Shapes";
import { Panel } from "../../shared/ui/Primitives";
import { percentText } from "../targets/targetsShared";
import {
  countText,
  sessionsText,
  type RankedTrainer,
} from "./trainerTargetsShared";

// TRN-TARGETS-01: where each trainer stands, for trainers, once the settings show it to them. Never a bonus.
type Props = {
  ranking: readonly RankedTrainer[];
  /** The reader, whose line stands out. */
  me: string | undefined;
  isArabic: boolean;
};

export default function TrainerRanking({ ranking, me, isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    <Panel>
      <h2 className="mb-3 text-lg font-black">
        {p("ترتيب المدربين", "Trainers by progress")}
      </h2>
      <ol className="space-y-1">
        {ranking.map((one) => {
          const name = one.trainer.name ?? p("بلا اسم", "No name");
          const mine = one.trainer.id === me;
          return (
            <li
              aria-current={mine ? "true" : undefined}
              className={`flex items-center gap-3 rounded-2xl p-2 ${mine ? "bg-slate-100 font-bold" : ""}`}
              key={one.trainer.id}
            >
              <span className="w-6 shrink-0 text-center font-black tabular-nums">
                {countText(one.rank, isArabic)}
              </span>
              <span className="person-name min-w-0 flex-1">
                <Monogram id={one.trainer.id} name={name} />
                <span className="truncate">
                  {name}
                  {mine && p(" (أنت)", " (you)")}
                </span>
              </span>
              <span className="w-28 shrink-0 text-sm tabular-nums">
                {percentText(one.percent, isArabic)}
                <span className="block text-xs font-normal text-slate-500">
                  {sessionsText(one.sessions, isArabic)}
                </span>
                <LevelBar kind="compare" max={100} value={one.percent} />
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
