import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { newIdempotencyKey } from "../hr/hrShared";
import { fromCents, readAmount, say } from "../targets/targetsShared";
import { Amount } from "./AccountingParts";
import {
  ACCOUNT_TYPES,
  TYPE_ORDER,
  accountText,
  accountingError,
  draftTotals,
  shiftDay,
  type AccountType,
  type AccountingOptions,
  type DraftLine,
  type Journal,
  type JournalKind,
} from "./accountingShared";

// ACC-02: writing a journal. An ordinary one has a debit and a credit side that come out equal. The opening balances ask for
// one figure for each account, on the side that account grows on, and the difference goes to its own account. The form says
// before sending whether the journal is posted at once or waits for somebody.
type Props = {
  kind: JournalKind;
  options: AccountingOptions;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (journal: Journal) => void;
};

/** The opening balances may go back a year, because books usually start from the beginning of one. */
const OPENING_DAYS = 366;
/** What the opening balances leave over stands here, so nobody writes it. */
const OPENING_ACCOUNT = "3000";
const MAX_LINES = 50;
const blank = (key: number): DraftLine => ({
  key,
  accountCode: "",
  debit: "",
  credit: "",
  description: "",
});
const growsOnDebit = (type: AccountType) =>
  type === "ASSET" || type === "EXPENSE";

export default function JournalForm({
  kind,
  options,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const opening = kind === "OPENING";
  const nextKey = useRef(3);
  const form = useRef<HTMLFormElement>(null);
  const [lines, setLines] = useState<DraftLine[]>([blank(1), blank(2)]);
  const [entryDate, setEntryDate] = useState(options.today);
  const [memo, setMemo] = useState(
    opening ? p("الأرصدة الافتتاحية", "Opening balances") : "",
  );
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same journal sent again after a lost answer keeps its key, so it is written once.
  const sent = useRef<{ body: string; key: string } | null>(null);
  const describes = !opening && fieldShown(layout, "lineDescription");

  const oldest = shiftDay(
    options.today,
    -(opening
      ? Math.max(OPENING_DAYS, options.backdateDays)
      : options.backdateDays),
  );
  const afterClosed = options.closedUntil && shiftDay(options.closedUntil, 1);
  const firstDay = afterClosed && afterClosed > oldest ? afterClosed : oldest;

  const accounts = options.accounts.filter(
    (account) =>
      !opening ||
      (account.code !== OPENING_ACCOUNT &&
        account.type !== "REVENUE" &&
        account.type !== "EXPENSE"),
  );
  const typeOf = (code: string) =>
    accounts.find((account) => account.code === code)?.type;

  const change = (key: number, next: Partial<DraftLine>) =>
    setLines((all) =>
      all.map((line) => (line.key === key ? { ...line, ...next } : line)),
    );

  // A line nobody touched is no line.
  const used = lines.filter(
    (line) => line.accountCode || line.debit.trim() || line.credit.trim(),
  );
  const lineProblem = (line: DraftLine): string | undefined => {
    if (!line.accountCode) return p("اختر الحساب.", "Choose an account.");
    const debit = line.debit.trim();
    const credit = line.credit.trim();
    if (debit && credit)
      return p(
        "اكتب المبلغ في جهة واحدة.",
        "Write the amount on one side only.",
      );
    if (readAmount(debit || credit) === null)
      return p(
        "اكتب المبلغ بالأرقام، مثل 1500 أو 1500.50.",
        "Enter the amount in digits, like 1500 or 1500.50.",
      );
    if (
      opening &&
      used.some(
        (other) =>
          other.key !== line.key && other.accountCode === line.accountCode,
      )
    )
      return p(
        "لكل حساب رصيد افتتاحي واحد.",
        "Each account has one opening balance.",
      );
    return undefined;
  };
  const totals = draftTotals(
    used.map((line) => ({
      debit: readAmount(line.debit),
      credit: readAmount(line.credit),
    })),
  );
  const memoProblem =
    memo.trim().length < 3
      ? p(
          "اكتب بياناً من ثلاثة أحرف على الأقل.",
          "Write a note of at least three letters.",
        )
      : undefined;
  const dayProblem =
    !entryDate || entryDate < firstDay || entryDate > options.today
      ? p("اختر يوماً من الأيام المتاحة.", "Choose one of the days allowed.")
      : undefined;
  const linesOk =
    used.length >= (opening ? 1 : 2) &&
    used.every((line) => !lineProblem(line)) &&
    (opening || totals.difference === 0);

  async function save() {
    setChecked(true);
    if (saving) return;
    if (memoProblem || dayProblem || !linesOk) {
      // The first thing to put right comes into view.
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    const body = {
      branchId: options.branchId,
      kind,
      entryDate,
      memo: memo.trim(),
      lines: used.map((line) => {
        const debit = readAmount(line.debit);
        const credit = readAmount(line.credit);
        return {
          accountCode: line.accountCode,
          ...(debit ? { debit } : {}),
          ...(credit ? { credit } : {}),
          ...(describes && line.description.trim()
            ? { description: line.description.trim() }
            : {}),
        };
      }),
    };
    const text = JSON.stringify(body);
    if (sent.current?.body !== text)
      sent.current = { body: text, key: newIdempotencyKey() };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Journal>("/accounting/journals", {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        }),
      );
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ القيد.", "Could not save the journal."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const apart = fromCents(Math.abs(totals.difference));
  const sums = { currency: options.currency, isArabic };

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        opening
          ? p("الأرصدة الافتتاحية", "Opening balances")
          : p("قيد يدوي جديد", "New journal")
      }
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        ref={form}
      >
        {error && <InlineAlert message={error} />}
        {opening && (
          <p className="text-sm text-text-secondary">
            {p(
              "اكتب ما يملكه الفرع وما عليه في أول يوم لحساباته. مستحقات الأعضاء محسوبة من فواتيرهم، فلا تُكتب هنا.",
              "Write what the branch owns and owes on the first day of its books. What members owe comes from their invoices, so it is not written here.",
            )}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            error={checked ? dayProblem : undefined}
            label={p("التاريخ", "Date")}
            max={options.today}
            min={firstDay}
            name="entryDate"
            onChange={(event) => setEntryDate(event.target.value)}
            required
            type="date"
            value={entryDate}
          />
          <TextAreaField
            error={checked ? memoProblem : undefined}
            label={p("البيان", "Note")}
            maxLength={500}
            name="memo"
            onChange={(event) => setMemo(event.target.value)}
            required
            rows={1}
            value={memo}
          />
        </div>

        <ol className="space-y-3">
          {lines.map((line, index) => {
            const touched = used.includes(line);
            const problem =
              checked && (touched || index < (opening ? 1 : 2))
                ? lineProblem(line)
                : undefined;
            const type = typeOf(line.accountCode);
            const side = type && !growsOnDebit(type) ? "credit" : "debit";
            const name = p(`السطر ${index + 1}`, `Line ${index + 1}`);
            return (
              <li
                className="space-y-3 rounded-2xl border border-slate-200 p-3"
                key={line.key}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-bold text-slate-500">{name}</p>
                  {lines.length > (opening ? 1 : 2) && (
                    <Button
                      aria-label={p(`حذف ${name}`, `Remove ${name}`)}
                      onClick={() =>
                        setLines((all) =>
                          all.filter((other) => other.key !== line.key),
                        )
                      }
                      size="sm"
                      variant="tertiary"
                    >
                      {p("حذف", "Remove")}
                    </Button>
                  )}
                </div>
                <div
                  className={`grid gap-3 ${opening ? "sm:grid-cols-[2fr_1fr]" : "sm:grid-cols-[2fr_1fr_1fr]"}`}
                >
                  <SelectField
                    error={problem}
                    label={p("الحساب", "Account")}
                    name={`account-${line.key}`}
                    onChange={(event) => {
                      const accountCode = event.target.value;
                      // An opening figure moves to the side its account grows on.
                      const nextType = typeOf(accountCode);
                      const figure = line.debit || line.credit;
                      change(line.key, {
                        accountCode,
                        ...(opening && nextType
                          ? growsOnDebit(nextType)
                            ? { debit: figure, credit: "" }
                            : { debit: "", credit: figure }
                          : {}),
                      });
                    }}
                    value={line.accountCode}
                  >
                    <option value="">
                      {p("اختر الحساب", "Choose an account")}
                    </option>
                    {TYPE_ORDER.map((group) => {
                      const own = accounts.filter(
                        (account) => account.type === group,
                      );
                      return (
                        own.length > 0 && (
                          <optgroup
                            key={group}
                            label={say(ACCOUNT_TYPES[group], isArabic)}
                          >
                            {own.map((account) => (
                              <option key={account.code} value={account.code}>
                                {`${account.code} · ${accountText(account, isArabic)}`}
                              </option>
                            ))}
                          </optgroup>
                        )
                      );
                    })}
                  </SelectField>
                  {opening ? (
                    <TextField
                      inputMode="decimal"
                      label={p(
                        `الرصيد (${options.currency})`,
                        `Balance (${options.currency})`,
                      )}
                      name={`balance-${line.key}`}
                      onChange={(event) =>
                        change(
                          line.key,
                          side === "debit"
                            ? { debit: event.target.value, credit: "" }
                            : { debit: "", credit: event.target.value },
                        )
                      }
                      value={line.debit || line.credit}
                    />
                  ) : (
                    <>
                      <TextField
                        inputMode="decimal"
                        label={p("مدين", "Debit")}
                        name={`debit-${line.key}`}
                        onChange={(event) =>
                          change(line.key, {
                            debit: event.target.value,
                            ...(event.target.value ? { credit: "" } : {}),
                          })
                        }
                        value={line.debit}
                      />
                      <TextField
                        inputMode="decimal"
                        label={p("دائن", "Credit")}
                        name={`credit-${line.key}`}
                        onChange={(event) =>
                          change(line.key, {
                            credit: event.target.value,
                            ...(event.target.value ? { debit: "" } : {}),
                          })
                        }
                        value={line.credit}
                      />
                    </>
                  )}
                </div>
                {describes && (
                  <TextField
                    label={p("بيان السطر", "About this line")}
                    maxLength={200}
                    name={`description-${line.key}`}
                    onChange={(event) =>
                      change(line.key, { description: event.target.value })
                    }
                    value={line.description}
                  />
                )}
              </li>
            );
          })}
        </ol>
        {lines.length < MAX_LINES && (
          <Button
            onClick={() => {
              const key = nextKey.current;
              nextKey.current += 1;
              setLines((all) => [...all, blank(key)]);
            }}
            size="sm"
            variant="secondary"
          >
            {p("إضافة سطر", "Add a line")}
          </Button>
        )}

        <div
          className="space-y-1 border-t border-slate-100 pt-3 text-sm"
          role="status"
        >
          {opening && used.length === 0 ? null : opening ? (
            <p>
              {totals.difference === 0
                ? p(
                    "ما يملكه الفرع يساوي ما عليه.",
                    "What the branch owns equals what it owes.",
                  )
                : p(
                    "الفرق يُسجَّل في حساب «أرصدة افتتاحية»: ",
                    "The difference goes to the opening balances account: ",
                  )}
              {totals.difference !== 0 && (
                <Amount className="font-black" value={apart} {...sums} />
              )}
            </p>
          ) : (
            <>
              <p>
                {p("مجموع المدين ", "Debits ")}
                <Amount className="font-black" value={totals.debit} {...sums} />
                {p("، ومجموع الدائن ", ", credits ")}
                <Amount
                  className="font-black"
                  value={totals.credit}
                  {...sums}
                />
              </p>
              {totals.difference !== 0 && (
                <p
                  className={
                    checked ? "font-bold text-rose-700" : "text-slate-500"
                  }
                >
                  {p("الفرق بينهما ", "They differ by ")}
                  <Amount value={apart} {...sums} />
                  {p("، ويجب أن يتساويا.", ", and have to be equal.")}
                </p>
              )}
            </>
          )}
          <p className="text-text-secondary">
            {options.postsAtOnce
              ? p(
                  "سيُرحَّل فوراً إلى الحسابات.",
                  "It is posted to the accounts now.",
                )
              : p(
                  "سينتظر موافقة شخص آخر قبل ترحيله.",
                  "It waits for somebody else's approval before it is posted.",
                )}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {options.postsAtOnce
              ? p("ترحيل القيد", "Post the journal")
              : p("إرسال للموافقة", "Send for approval")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
