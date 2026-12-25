import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState } from "react";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import { SearchField } from "../../shared/ui/SearchField";
import { Trash2 } from "../../shared/ui/solidGlyphs";
import {
  MUSCLES,
  MUSCLE_KEYS,
  SLOTS,
  SLOT_KEYS,
  figureOk,
  newLine,
  say,
  type DraftLine,
  type Exercise,
  type Kind,
  type Meal,
  type Slot,
} from "./fitnessShared";

// FIT-PLANS-01: the days of a plan or a template, each with its exercises or meals in order. The page's layout says
// whether the weight, the rest and the note of a line are asked for; what a line already holds is kept either way.
const SHOWN = 12;
type Thing = Exercise | Meal;
const groupOf = (thing: Thing): string =>
  "muscleGroup" in thing ? thing.muscleGroup : thing.slot;

type Props = {
  kind: Kind;
  days: number;
  library: readonly Thing[];
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  layout: ScreenLayout;
  isArabic: boolean;
};

export default function LinesEditor({
  kind,
  days,
  library,
  lines,
  onChange,
  layout,
  isArabic,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [day, setDay] = useState(1);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const current = Math.min(day, days);
  const workout = kind === "WORKOUT";

  const found = useMemo(() => {
    const words = search.trim().toLowerCase();
    return library.filter(
      (thing) =>
        thing.isActive &&
        (!group || groupOf(thing) === group) &&
        (!words || thing.name.toLowerCase().includes(words)),
    );
  }, [library, search, group]);
  const today = lines.filter((l) => l.dayNo === current);

  const change = (key: number, next: Partial<DraftLine>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...next } : l)));

  // Swaps with the neighbour of the same day; the lines of the other days stay where they are.
  function move(line: DraftLine, by: 1 | -1) {
    const other = today[today.indexOf(line) + by];
    if (!other) return;
    onChange(lines.map((l) => (l === line ? other : l === other ? line : l)));
  }

  return (
    <div className="space-y-4">
      <div
        aria-label={p("أيام الخطة", "Days of the plan")}
        className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
        role="group"
      >
        {Array.from({ length: days }, (_, i) => i + 1).map((n) => {
          const count = lines.filter((l) => l.dayNo === n).length;
          return (
            <button
              aria-pressed={current === n}
              className={`rounded-md px-3 py-1 text-xs font-bold ${current === n ? "bg-slate-900 text-white" : "text-slate-600"}`}
              key={n}
              onClick={() => setDay(n)}
              type="button"
            >
              {p(`اليوم ${n}`, `Day ${n}`)}
              {count > 0 && ` (${count})`}
            </button>
          );
        })}
      </div>

      {today.length === 0 ? (
        <p className="text-sm text-slate-500">
          {workout
            ? p(
                "يوم راحة حتى تضيف إليه تمريناً.",
                "A rest day until you add an exercise.",
              )
            : p("لا وجبات في هذا اليوم بعد.", "No meals on this day yet.")}
        </p>
      ) : (
        <ol className="space-y-3">
          {today.map((line, at) => (
            <li
              className="space-y-3 rounded-2xl border border-slate-200 p-3"
              key={line.key}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 font-bold">
                  {at + 1}. {line.name}
                </p>
                <div className="flex shrink-0 gap-1">
                  <Button
                    aria-label={p(`تقديم ${line.name}`, `Move ${line.name} up`)}
                    disabled={at === 0}
                    onClick={() => move(line, -1)}
                    size="sm"
                    variant="tertiary"
                  >
                    <ArrowUp aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    aria-label={p(
                      `تأخير ${line.name}`,
                      `Move ${line.name} down`,
                    )}
                    disabled={at === today.length - 1}
                    onClick={() => move(line, 1)}
                    size="sm"
                    variant="tertiary"
                  >
                    <ArrowDown aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    aria-label={p(`إزالة ${line.name}`, `Remove ${line.name}`)}
                    onClick={() =>
                      onChange(lines.filter((l) => l.key !== line.key))
                    }
                    size="sm"
                    variant="tertiary"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {workout ? (
                  <>
                    <TextField
                      error={
                        figureOk("sets", line.sets)
                          ? undefined
                          : p("من 1 إلى 50", "1 to 50")
                      }
                      inputMode="numeric"
                      label={p("المجموعات", "Sets")}
                      onChange={(e) =>
                        change(line.key, { sets: e.target.value })
                      }
                      value={line.sets}
                    />
                    <TextField
                      label={p("التكرارات", "Reps")}
                      maxLength={20}
                      onChange={(e) =>
                        change(line.key, { reps: e.target.value })
                      }
                      placeholder="8-12"
                      value={line.reps}
                    />
                    {isShown(layout, "columns", "weight") && (
                      <TextField
                        label={p("الوزن", "Weight")}
                        maxLength={30}
                        onChange={(e) =>
                          change(line.key, { weight: e.target.value })
                        }
                        value={line.weight}
                      />
                    )}
                    <TextField
                      error={
                        figureOk("minutes", line.minutes)
                          ? undefined
                          : p("من 1 إلى 600", "1 to 600")
                      }
                      inputMode="numeric"
                      label={p("الدقائق", "Minutes")}
                      onChange={(e) =>
                        change(line.key, { minutes: e.target.value })
                      }
                      value={line.minutes}
                    />
                    {isShown(layout, "columns", "rest") && (
                      <TextField
                        error={
                          figureOk("restSeconds", line.restSeconds)
                            ? undefined
                            : p("من 0 إلى 3600", "0 to 3600")
                        }
                        inputMode="numeric"
                        label={p("الراحة بالثواني", "Rest (seconds)")}
                        onChange={(e) =>
                          change(line.key, { restSeconds: e.target.value })
                        }
                        value={line.restSeconds}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <SelectField
                      label={p("الوقت", "When")}
                      onChange={(e) =>
                        change(line.key, { slot: e.target.value as Slot })
                      }
                      value={line.slot}
                    >
                      {SLOT_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {say(SLOTS[key], isArabic)}
                        </option>
                      ))}
                    </SelectField>
                    <TextField
                      label={p("الكمية", "Amount")}
                      maxLength={60}
                      onChange={(e) =>
                        change(line.key, { amount: e.target.value })
                      }
                      value={line.amount}
                    />
                  </>
                )}
              </div>
              {isShown(layout, "columns", "lineNote") && (
                <TextField
                  label={p("ملاحظة", "Note")}
                  maxLength={300}
                  onChange={(e) => change(line.key, { note: e.target.value })}
                  value={line.note}
                />
              )}
            </li>
          ))}
        </ol>
      )}

      <section
        aria-label={
          workout
            ? p("إضافة تمرين", "Add an exercise")
            : p("إضافة وجبة", "Add a meal")
        }
        className="space-y-3 rounded-2xl bg-slate-50 p-3"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <SearchField
            clearLabel={p("مسح البحث", "Clear the search")}
            label={
              workout
                ? p("ابحث عن تمرين", "Search the exercises")
                : p("ابحث عن وجبة", "Search the meals")
            }
            onChange={setSearch}
            showLabel
            value={search}
          />
          <SelectField
            label={workout ? p("العضلة", "Muscle") : p("الوقت", "When")}
            onChange={(e) => setGroup(e.target.value)}
            value={group}
          >
            <option value="">{p("الكل", "All")}</option>
            {workout
              ? MUSCLE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {say(MUSCLES[key], isArabic)}
                  </option>
                ))
              : SLOT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {say(SLOTS[key], isArabic)}
                  </option>
                ))}
          </SelectField>
        </div>
        {found.length === 0 && (
          <p className="text-sm text-slate-500">
            {p(
              "لا شيء بهذا الاسم في المكتبة.",
              "Nothing by that name in the library.",
            )}
          </p>
        )}
        <ul className="flex flex-wrap gap-2">
          {found.slice(0, SHOWN).map((thing) => (
            <li key={thing.id}>
              <Button
                onClick={() => onChange([...lines, newLine(current, thing)])}
                size="sm"
                variant="secondary"
              >
                {thing.name}
              </Button>
            </li>
          ))}
        </ul>
        {found.length > SHOWN && (
          <p className="text-xs text-slate-500">
            {p(
              `${found.length - SHOWN} أخرى. ابحث بالاسم لتجدها.`,
              `${found.length - SHOWN} more. Search by name to find them.`,
            )}
          </p>
        )}
      </section>
    </div>
  );
}
