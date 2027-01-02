import { useMemo, useState } from "react";
import { Button } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { Amount } from "../accounting/AccountingParts";
import { dayText } from "../accounting/accountingShared";
import { money } from "../targets/targetsShared";
import {
  isOut,
  likelyFirst,
  matchSum,
  sumOf,
  withoutSign,
  type BookLine,
  type StatementLine,
} from "./bankShared";

// FIN-PAGES-01: choosing lines of the books: what one line of the bank is, or lines that cancel each other out and never reached the
// bank. The window says all the time how far the two sides are apart.
type Props = {
  /** The line of the bank; null when the chosen entries have to cancel out. */
  line: StatementLine | null;
  entries: BookLine[];
  currency: string;
  isArabic: boolean;
  busy: boolean;
  error: string | null;
  /** Settings can take away posting what the bank kept. */
  offersCharge: boolean;
  entryText: (entry: BookLine) => string;
  onClose: () => void;
  onPick: (entries: string[], charge: boolean) => Promise<void>;
};
/** The most the server ties at once. */
const MOST = 200;

export default function EntryPicker({
  line,
  entries,
  currency,
  isArabic,
  busy,
  error,
  offersCharge,
  entryText,
  onClose,
  onPick,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [q, setQ] = useState("");
  const ordered = useMemo(
    () => (line ? likelyFirst(line, entries) : entries),
    [line, entries],
  );
  const wanted = q.trim().toLowerCase();
  const listed = ordered.filter(
    (entry) =>
      chosen.has(entry.id) ||
      wanted === "" ||
      `${entryText(entry)} ${entry.amount}`.toLowerCase().includes(wanted),
  );
  const picked = ordered.filter((entry) => chosen.has(entry.id));
  const sum = line ? matchSum(line.amount, picked) : null;
  const cancels = picked.length > 1 && sumOf(picked) === 0;
  const showsCharge = sum?.state === "charge";
  // With nothing chosen, money that went out can be a charge as a whole.
  const canPick = line
    ? sum?.state === "equal"
      ? picked.length > 0
      : showsCharge && offersCharge
    : cancels;

  function toggle(id: string) {
    setChosen((before) => {
      const next = new Set(before);
      if (!next.delete(id) && next.size < MOST) next.add(id);
      return next;
    });
  }

  const says = (): string => {
    if (!line || !sum)
      return picked.length < 2
        ? p("اختر قيدين أو أكثر.", "Choose two entries or more.")
        : cancels
          ? p("مجموعها صفر.", "They add up to zero.")
          : p(
              `مجموعها ${money((sumOf(picked) / 100).toFixed(2), currency, isArabic)}، ويجب أن يكون صفراً.`,
              `They add up to ${money((sumOf(picked) / 100).toFixed(2), currency, isArabic)} and have to come to zero.`,
            );
    const apart = money(sum.apart, currency, isArabic);
    if (sum.state === "equal")
      return p("المبلغان متساويان.", "The two sides are equal.");
    if (sum.state === "more")
      return p(
        picked.length === 0
          ? "اختر ما يقابل هذا السطر في الدفاتر."
          : `في البنك أكثر مما اخترته بمقدار ${apart}. اختر الباقي.`,
        picked.length === 0
          ? "Choose what this line is in the books."
          : `The bank shows ${apart} more than you chose. Choose the rest.`,
      );
    if (!offersCharge)
      return p(
        `في الدفاتر أكثر من هذا السطر بمقدار ${apart}.`,
        `The books say ${apart} more than this line.`,
      );
    return picked.length === 0
      ? p(
          `السطر كله (${apart}) يُسجَّل رسوماً بنكية، أو اختر ما يقابله.`,
          `The whole line (${apart}) is recorded as a bank charge, or choose what it is.`,
        )
      : p(
          `الفرق ${apart} يُسجَّل رسوماً بنكية.`,
          `The ${apart} between them is recorded as a bank charge.`,
        );
  };

  return (
    <Modal
      asksBeforeLosing={false}
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        line
          ? p("ما هذا السطر في الدفاتر؟", "What is this line in the books?")
          : p("قيود يلغي بعضها بعضاً", "Entries that cancel out")
      }
      wide
    >
      <div className="space-y-4">
        {line ? (
          <p className="rounded-xl bg-slate-50 p-3 text-sm">
            <span className="tabular-nums">
              {dayText(line.bookedOn, isArabic)}
            </span>{" "}
            {line.description && <bdi>{line.description}</bdi>}{" "}
            <Amount
              className="font-extrabold"
              currency={currency}
              isArabic={isArabic}
              value={withoutSign(line.amount)}
            />{" "}
            {isOut(line.amount)
              ? p("خرج من الحساب", "went out")
              : p("دخل الحساب", "came in")}
          </p>
        ) : (
          <p className="text-sm text-slate-600">
            {p(
              "مثل دفعة واستردادها في اليوم نفسه: لم يصل أي منهما إلى البنك.",
              "Like a payment and its refund on the same day: neither ever reached the bank.",
            )}
          </p>
        )}
        {entries.length > 8 && (
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p(
              "ابحث بالبيان أو المبلغ أو المرجع",
              "Search by note, amount or reference",
            )}
            onChange={setQ}
            value={q}
          />
        )}
        {listed.length === 0 ? (
          <p className="text-sm text-slate-500">
            {p(
              "لا قيود غير مربوطة هنا. سجّل الحركة في صفحتها أولاً، مثل المصروفات أو الإيرادات الأخرى.",
              "No untied entries here. Record the movement on its own page first, such as expenses or other income.",
            )}
          </p>
        ) : (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {listed.slice(0, 200).map((entry) => (
              <li key={entry.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 p-3 text-sm">
                  <input
                    checked={chosen.has(entry.id)}
                    onChange={() => toggle(entry.id)}
                    type="checkbox"
                  />
                  <span className="min-w-0 flex-1">
                    <bdi className="block">{entryText(entry)}</bdi>
                    <span className="text-xs tabular-nums text-slate-500">
                      {dayText(entry.day, isArabic)}
                      {entry.afterStatement &&
                        ` · ${p("بعد نهاية الكشف", "after the statement")}`}
                    </span>
                  </span>
                  <span className="whitespace-nowrap">
                    <Amount
                      className="font-bold"
                      currency={currency}
                      isArabic={isArabic}
                      value={withoutSign(entry.amount)}
                    />{" "}
                    <span className="text-xs text-slate-500">
                      {isOut(entry.amount) ? p("خرج", "out") : p("دخل", "in")}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {error && <InlineAlert message={error} />}
        <p className="text-sm font-bold" role="status">
          {says()}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button
            disabled={!canPick}
            loading={busy}
            onClick={() =>
              void onPick(
                picked.map((entry) => entry.id),
                showsCharge,
              )
            }
          >
            {showsCharge && offersCharge
              ? picked.length === 0
                ? p("تسجيله رسوماً بنكية", "Record as a bank charge")
                : p("ربط وتسجيل الفرق", "Tie and record the rest")
              : p("ربط", "Tie")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
