import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { FileDrop } from "../../shared/ui/FileDrop";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import { accountingError, dayText } from "../accounting/accountingShared";
import { downloadText } from "../hr/attendanceCsv";
import { newIdempotencyKey } from "../hr/hrShared";
import { money, readAmount } from "../targets/targetsShared";
import {
  COLUMNS,
  canRead,
  guessPlaces,
  readLines,
  readRows,
  type Column,
  type FileProblem,
  type NewLine,
  type Places,
} from "./bankFile";
import { sumOf, type StatementDetail } from "./bankShared";

// FIN-PAGES-01: the lines of a statement, typed one after the other or read from the bank's own file. The file is read here in the
// browser; only its lines are sent, and nothing is sent before the person has seen how many there are and what they add up to.
type Props = {
  statement: StatementDetail;
  layout: ScreenLayout;
  isArabic: boolean;
  onAdded: () => void;
  onClose: () => void;
};
type Way = "one" | "file";
/** The most one request takes. */
const AT_ONCE = 500;
const SAMPLE =
  "\uFEFFdate,description,reference,debit,credit\n2027-01-05,POS settlement,TRX-1001,,15000.00\n2027-01-06,Monthly fee,,25.00,\n";

export default function LinesForm({
  statement,
  layout,
  isArabic,
  onAdded,
  onClose,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const importShown = isShown(layout, "buttons", "importLines");
  const [way, setWay] = useState<Way>("one");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(0);
  const sent = useRef<{ body: string; key: string } | null>(null);

  async function send(lines: NewLine[]): Promise<boolean> {
    if (saving || lines.length === 0) return false;
    setSaving(true);
    setError(null);
    try {
      for (let from = 0; from < lines.length; from += AT_ONCE) {
        const body = { lines: lines.slice(from, from + AT_ONCE) };
        const text = JSON.stringify(body);
        // The same lines sent again after a lost answer are written once.
        if (sent.current?.body !== text)
          sent.current = { body: text, key: newIdempotencyKey() };
        await apiRequest<StatementDetail>(
          `/bank/statements/${encodeURIComponent(statement.id)}/lines`,
          {
            method: "POST",
            body,
            headers: { "Idempotency-Key": sent.current.key },
          },
        );
        sent.current = null;
        setAdded((count) => count + body.lines.length);
      }
      return true;
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الأسطر.", "Could not save the lines."),
        ),
      );
      return false;
    } finally {
      setSaving(false);
      onAdded();
    }
  }

  const body = (which: Way) =>
    which === "one" ? (
      <OneLine
        isArabic={isArabic}
        layout={layout}
        onSend={send}
        saving={saving}
        statement={statement}
      />
    ) : (
      <FromFile
        isArabic={isArabic}
        layout={layout}
        onSend={async (lines) => {
          if (await send(lines)) onClose();
        }}
        saving={saving}
        statement={statement}
      />
    );

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("أسطر من كشف البنك", "Lines from the bank's statement")}
      wide
    >
      <div className="space-y-4">
        {error && <InlineAlert message={error} />}
        {added > 0 && (
          <p className="text-sm font-bold text-emerald-700" role="status">
            {p(`الأسطر التي أُضيفت: ${added}.`, `Lines added: ${added}.`)}
          </p>
        )}
        {importShown ? (
          <>
            <Tabs
              idBase="bank-lines"
              items={[
                { id: "one", label: p("كتابة سطر", "Write a line") },
                { id: "file", label: p("ملف من البنك", "The bank's file") },
              ]}
              label={p("طريقة الإضافة", "How to add")}
              onChange={(next: Way) => {
                setError(null);
                setWay(next);
              }}
              value={way}
              variant="pill"
            />
            <TabPanel idBase="bank-lines" value={way}>
              {body(way)}
            </TabPanel>
          </>
        ) : (
          body("one")
        )}
      </div>
    </Modal>
  );
}

type PartProps = {
  statement: StatementDetail;
  layout: ScreenLayout;
  isArabic: boolean;
  saving: boolean;
};

function OneLine({
  statement,
  layout,
  isArabic,
  saving,
  onSend,
}: PartProps & { onSend: (lines: NewLine[]) => Promise<boolean> }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const empty = { amount: "", description: "", reference: "" };
  const [draft, setDraft] = useState({
    ...empty,
    bookedOn: statement.endsOn,
    way: "in" as "in" | "out",
  });
  const [checked, setChecked] = useState(false);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));
  const amount = readAmount(draft.amount);
  const missing = {
    bookedOn:
      draft.bookedOn >= statement.startsOn && draft.bookedOn <= statement.endsOn
        ? ""
        : p("اختر يوماً من أيام الكشف.", "Choose a day of the statement."),
    amount: amount
      ? ""
      : p(
          "اكتب المبلغ بالأرقام، مثل 1500 أو 1500.50.",
          "Enter the amount in digits, like 1500 or 1500.50.",
        ),
    description:
      fieldRequired(layout, "description") && !draft.description.trim()
        ? p("اكتب البيان.", "Write the description.")
        : "",
    reference:
      fieldRequired(layout, "reference") && !draft.reference.trim()
        ? p("اكتب رقم المرجع.", "Write the reference number.")
        : "",
  };
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!amount || Object.values(missing).some((text) => text !== "")) return;
    const done = await onSend([
      {
        bookedOn: draft.bookedOn,
        amount: draft.way === "in" ? amount : `-${amount}`,
        ...(fieldShown(layout, "description") && draft.description.trim()
          ? { description: draft.description.trim() }
          : {}),
        ...(fieldShown(layout, "reference") && draft.reference.trim()
          ? { reference: draft.reference.trim() }
          : {}),
      },
    ]);
    // The day and the direction stay: the next line is usually beside this one.
    if (done) {
      setChecked(false);
      change(empty);
    }
  }

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          error={shown("bookedOn")}
          label={p("التاريخ في الكشف", "Date on the statement")}
          max={statement.endsOn}
          min={statement.startsOn}
          name="bookedOn"
          onChange={(event) => change({ bookedOn: event.target.value })}
          required
          type="date"
          value={draft.bookedOn}
        />
        <SelectField
          label={p("الحركة", "Movement")}
          name="way"
          onChange={(event) =>
            change({ way: event.target.value as "in" | "out" })
          }
          value={draft.way}
        >
          <option value="in">{p("دخل الحساب", "Came in")}</option>
          <option value="out">{p("خرج من الحساب", "Went out")}</option>
        </SelectField>
        <TextField
          error={shown("amount")}
          inputMode="decimal"
          label={p(
            `المبلغ (${statement.currency})`,
            `Amount (${statement.currency})`,
          )}
          name="amount"
          onChange={(event) => change({ amount: event.target.value })}
          required
          value={draft.amount}
        />
      </div>
      {fieldShown(layout, "description") && (
        <TextField
          error={shown("description")}
          label={p("البيان", "Description")}
          maxLength={200}
          name="description"
          onChange={(event) => change({ description: event.target.value })}
          required={fieldRequired(layout, "description")}
          value={draft.description}
        />
      )}
      {fieldShown(layout, "reference") && (
        <TextField
          error={shown("reference")}
          label={p("رقم المرجع", "Reference number")}
          maxLength={80}
          name="reference"
          onChange={(event) => change({ reference: event.target.value })}
          required={fieldRequired(layout, "reference")}
          value={draft.reference}
        />
      )}
      <div className="flex justify-end">
        <Button loading={saving} type="submit">
          {p("إضافة السطر", "Add the line")}
        </Button>
      </div>
    </form>
  );
}

function FromFile({
  statement,
  layout,
  isArabic,
  saving,
  onSend,
}: PartProps & { onSend: (lines: NewLine[]) => Promise<void> }) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [rows, setRows] = useState<string[][] | null>(null);
  const [places, setPlaces] = useState<Places>({});
  const [dayFirst, setDayFirst] = useState(true);
  const [refusal, setRefusal] = useState<string | null>(null);

  const columnWords: Record<Column, string> = {
    date: p("التاريخ", "Date"),
    description: p("البيان", "Description"),
    reference: p("المرجع", "Reference"),
    amount: p("المبلغ بإشارته", "Amount with its sign"),
    in: p("ما دخل (دائن)", "Came in (credit)"),
    out: p("ما خرج (مدين)", "Went out (debit)"),
  };
  const problemWords: Record<FileProblem["why"], string> = {
    DATE: p("تاريخ غير مقروء", "the date cannot be read"),
    OUTSIDE: p("خارج أيام الكشف", "outside the statement's days"),
    AMOUNT: p("مبلغ غير مقروء", "the amount cannot be read"),
  };

  function take(text: string, from: string | null) {
    setName(from);
    const read = readRows(text);
    if (read.length < 2) {
      setRows(null);
      setRefusal(
        p(
          "الملف فارغ أو بلا سطر عناوين.",
          "The file is empty or has no row of names.",
        ),
      );
      return;
    }
    setRefusal(null);
    setRows(read);
    setPlaces(guessPlaces(read[0] ?? []));
  }
  async function choose(file: File | undefined) {
    if (!file) return;
    setRows(null);
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setRefusal(
        p(
          "اختر ملفاً بصيغة CSV. ملف Excel يُحفظ أولاً بهذه الصيغة.",
          "Choose a CSV file. Save an Excel file in that format first.",
        ),
      );
      return;
    }
    if (file.size > 2_000_000) {
      setRefusal(
        p("حجم الملف يتجاوز 2 ميغابايت.", "The file is larger than 2 MB."),
      );
      return;
    }
    take(await file.text(), file.name);
  }

  const ready = canRead(places);
  const answer =
    rows && ready
      ? readLines(rows.slice(1), places, {
          dayFirst,
          from: statement.startsOn,
          to: statement.endsOn,
        })
      : null;
  const unwritten =
    answer &&
    (["description", "reference"] as const).find(
      (field) =>
        fieldRequired(layout, field) &&
        answer.lines.some((line) => !line[field]),
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        {p(
          "نزّل كشف الحساب من البنك بصيغة CSV، أو انسخ صفوفه مع سطر العناوين. تُقرأ هنا، ولا يُرسل شيء قبل أن تراجعه.",
          "Download the statement from the bank as CSV, or copy its rows with the row of names. They are read here, and nothing is sent before you check it.",
        )}{" "}
        <button
          className="font-bold underline"
          onClick={() => downloadText("bank-sample.csv", SAMPLE)}
          type="button"
        >
          {p("تنزيل نموذج", "Download a sample")}
        </button>
      </p>
      <FileDrop
        disabled={saving}
        hint={p("أو اسحب الملف إلى هنا", "or drop the file here")}
        onFile={(file) => void choose(file)}
      >
        <input
          accept=".csv,.txt,text/csv,text/plain"
          aria-label={p("ملف كشف البنك", "The bank's file")}
          className="sr-only"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.currentTarget.value = "";
          }}
          ref={input}
          type="file"
        />
        <Button
          disabled={saving}
          onClick={() => input.current?.click()}
          variant="secondary"
        >
          {p("اختيار ملف CSV", "Choose a CSV file")}
        </Button>
      </FileDrop>
      {!rows && (
        <div className="space-y-2">
          <TextAreaField
            dir="ltr"
            label={p("أو الصق الصفوف هنا", "Or paste the rows here")}
            name="pasted"
            onChange={(event) => setPasted(event.target.value)}
            value={pasted}
          />
          {pasted.trim() !== "" && (
            <Button
              onClick={() => take(pasted, null)}
              size="sm"
              variant="secondary"
            >
              {p("قراءة الصفوف", "Read the rows")}
            </Button>
          )}
        </div>
      )}
      {refusal && <InlineAlert message={refusal} />}
      {rows && (
        <div className="space-y-4">
          {name && (
            <p className="text-xs text-slate-500" dir="auto">
              {name}
            </p>
          )}
          <fieldset className="space-y-3">
            <legend className="text-sm font-extrabold">
              {p("أعمدة الملف", "The file's columns")}
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {COLUMNS.filter(
                (column) =>
                  (column !== "description" && column !== "reference") ||
                  fieldShown(layout, column),
              ).map((column) => (
                <SelectField
                  key={column}
                  label={columnWords[column]}
                  name={`column-${column}`}
                  onChange={(event) =>
                    setPlaces((before) => ({
                      ...before,
                      [column]:
                        event.target.value === ""
                          ? undefined
                          : Number(event.target.value),
                    }))
                  }
                  value={places[column] ?? ""}
                >
                  <option value="">{p("لا يوجد", "None")}</option>
                  {(rows[0] ?? []).map((title, index) => (
                    <option key={`${index}-${title}`} value={index}>
                      {title || p(`عمود ${index + 1}`, `Column ${index + 1}`)}
                    </option>
                  ))}
                </SelectField>
              ))}
              <SelectField
                label={p("ترتيب التاريخ", "Order of the date")}
                name="dayFirst"
                onChange={(event) => setDayFirst(event.target.value === "day")}
                value={dayFirst ? "day" : "month"}
              >
                <option value="day">{p("اليوم ثم الشهر", "Day, month")}</option>
                <option value="month">
                  {p("الشهر ثم اليوم", "Month, day")}
                </option>
              </SelectField>
            </div>
          </fieldset>
          {!ready && (
            <InlineAlert
              message={p(
                "حدّد عمود التاريخ وعمود المبلغ.",
                "Say which column is the date and which is the amount.",
              )}
            />
          )}
          {answer && answer.problems.length > 0 && (
            <div className="space-y-1 text-sm">
              <p className="font-bold text-amber-700">
                {p(
                  `صفوف لن تُضاف: ${answer.problems.length}.`,
                  `Rows that will not be added: ${answer.problems.length}.`,
                )}
              </p>
              <ul className="text-xs text-slate-600">
                {answer.problems.slice(0, 5).map((problem) => (
                  <li key={problem.row}>
                    {p(`الصف ${problem.row}`, `Row ${problem.row}`)}:{" "}
                    {problemWords[problem.why]}
                  </li>
                ))}
                {answer.problems.length > 5 && <li>…</li>}
              </ul>
            </div>
          )}
          {unwritten && (
            <InlineAlert
              message={p(
                `في الملف أسطر بلا ${columnWords[unwritten]}، وهو إلزامي من الإعدادات.`,
                `Some lines have no ${columnWords[unwritten].toLowerCase()}, which Settings require.`,
              )}
            />
          )}
          {answer && answer.lines.length > 0 && (
            <>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                {answer.lines.slice(0, 5).map((line, index) => (
                  <li
                    className="flex flex-wrap justify-between gap-2 p-3"
                    key={index}
                  >
                    <span>
                      <span className="tabular-nums">
                        {dayText(line.bookedOn, isArabic)}
                      </span>{" "}
                      <bdi>{line.description}</bdi>
                    </span>
                    <bdi className="font-bold tabular-nums">
                      {money(line.amount, statement.currency, isArabic)}
                    </bdi>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-bold" role="status">
                  {p(
                    `الأسطر: ${answer.lines.length}، ومجموعها ${money((sumOf(answer.lines) / 100).toFixed(2), statement.currency, isArabic)}.`,
                    `Lines: ${answer.lines.length}, adding up to ${money((sumOf(answer.lines) / 100).toFixed(2), statement.currency, isArabic)}.`,
                  )}
                </p>
                <Button
                  disabled={Boolean(unwritten)}
                  loading={saving}
                  onClick={() => void onSend(answer.lines)}
                >
                  {p("إضافة الأسطر", "Add the lines")}
                </Button>
              </div>
            </>
          )}
          {answer &&
            answer.lines.length === 0 &&
            answer.problems.length === 0 && (
              <p className="text-sm text-slate-500">
                {p("لا حركة في هذا الملف.", "This file has no movement.")}
              </p>
            )}
        </div>
      )}
    </div>
  );
}
