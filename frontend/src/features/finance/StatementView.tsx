import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { BackArrow } from "../../shared/ui/DirectionIcons";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { Amount, Answer } from "../accounting/AccountingParts";
import {
  accountText,
  accountingError,
  dayText,
  isZero,
  personText,
  sourceText,
} from "../accounting/accountingShared";
import { memoText } from "../accounting/entryNotes";
import { useAccounting } from "../accounting/useAccounting";
import { downloadText } from "../hr/attendanceCsv";
import { newIdempotencyKey } from "../hr/hrShared";
import { csvText } from "../hr/staffScreensShared";
import { momentText } from "../people/peopleShared";
import { money } from "../targets/targetsShared";
import EntryPicker from "./EntryPicker";
import LinesForm from "./LinesForm";
import StatementEdit from "./StatementEdit";
import {
  isOut,
  withoutSign,
  type BookLine,
  type StatementDetail,
  type StatementLine,
} from "./bankShared";

// FIN-PAGES-01: one statement: its lines, what each is in the books, what the books hold and the bank does not show, and what is
// still left before it can close.
type Props = {
  id: string;
  layout: ScreenLayout;
  isArabic: boolean;
  onBack: () => void;
};
type Open =
  | { kind: "lines" }
  | { kind: "edit" }
  | { kind: "match"; line: StatementLine }
  | { kind: "offset" };

export default function StatementView({ id, layout, isArabic, onBack }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const path = `/bank/statements/${encodeURIComponent(id)}`;
  const read = useAccounting<StatementDetail>({
    group: `bank-statement:${id}`,
    path,
    isArabic,
    fallback: p("تعذر تحميل الكشف.", "Could not load the statement."),
    paused: open !== null || busy !== null,
  });
  const button = (key: string) => isShown(layout, "buttons", key);

  /** One step on this statement. The same step sent again after a lost answer keeps its key. */
  async function step(
    name: string,
    send: (key: string) => Promise<StatementDetail>,
    done: (answer: StatementDetail) => string,
  ): Promise<boolean> {
    if (busy) return false;
    const key = keys.current.get(name) ?? newIdempotencyKey();
    keys.current.set(name, key);
    setBusy(name);
    setError(null);
    try {
      const answer = await send(key);
      keys.current.delete(name);
      notify(done(answer), { tone: "success" });
      await read.reload();
      return true;
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("لم تتم الخطوة.", "The step was not done."),
        ),
      );
      await read.reload();
      return false;
    } finally {
      setBusy(null);
    }
  }

  const post = (to: string, body?: unknown, key?: string) =>
    apiRequest<StatementDetail>(`${path}/${to}`, {
      method: "POST",
      ...(body === undefined ? {} : { body }),
      ...(key ? { headers: { "Idempotency-Key": key } } : {}),
    });

  const autoMatch = () =>
    step(
      "auto",
      () => post("auto-match"),
      (answer) => {
        const count = answer.justMatched ?? 0;
        return count === 0
          ? p(
              "لم أجد سطراً له قيد واحد مؤكد. اربط الباقي بنفسك.",
              "No line has one certain entry. Tie the rest yourself.",
            )
          : p(
              `الأسطر التي رُبطت تلقائياً: ${count}.`,
              `Lines tied by themselves: ${count}.`,
            );
      },
    );

  async function untie(line: StatementLine) {
    const sure = await askConfirm({
      title: p("فك ربط هذا السطر؟", "Untie this line?"),
      message: line.charge
        ? p(
            "تُلغى الرسوم البنكية التي سُجلت منه بقيد عكسي.",
            "The bank charge posted from it is taken back with an opposite entry.",
          )
        : p(
            "يعود السطر وقيوده إلى ما لم يُربط بعد.",
            "The line and its entries go back to what is not tied.",
          ),
      confirmLabel: p("فك الربط", "Untie"),
    });
    if (!sure) return;
    await step(
      `untie:${line.id}`,
      (key) => post(`lines/${line.id}/unmatch`, undefined, key),
      () => p("فُك الربط.", "Untied."),
    );
  }

  async function removeLine(line: StatementLine) {
    const sure = await askConfirm({
      title: p("حذف هذا السطر من الكشف؟", "Delete this line?"),
      message: p(
        "يُحذف من الكشف فقط، ولا يتغير شيء في الدفاتر.",
        "It leaves the statement only. Nothing changes in the books.",
      ),
      confirmLabel: p("حذف السطر", "Delete the line"),
      tone: "danger",
    });
    if (!sure) return;
    await step(
      `remove:${line.id}`,
      () =>
        apiRequest<StatementDetail>(`${path}/lines/${line.id}`, {
          method: "DELETE",
        }),
      () => p("حُذف السطر.", "Line deleted."),
    );
  }

  async function close(data: StatementDetail) {
    const apart = data.figures.difference;
    let note: string | undefined;
    if (isZero(apart)) {
      const sure = await askConfirm({
        title: p("إغلاق الكشف؟", "Close the statement?"),
        message: p(
          "لا فرق بلا تفسير بين البنك والدفاتر. يمكن فتحه من جديد ما دام آخر كشف للحساب.",
          "No gap between the bank and the books is left unexplained. It can be opened again while it is the account's last one.",
        ),
        confirmLabel: p("إغلاق الكشف", "Close it"),
      });
      if (!sure) return;
    } else {
      const text = await askText({
        title: p("بقي فرق. ما سببه؟", "A difference is left. Why?"),
        message: p(
          `الفرق ${money(apart, data.currency, isArabic)}. يُحفظ السبب مع الكشف ولا يُسجَّل قيد.`,
          `The difference is ${money(apart, data.currency, isArabic)}. The reason is kept with the statement and nothing is posted.`,
        ),
        label: p("السبب", "Reason"),
        required: true,
        maxLength: 500,
        confirmLabel: p("إغلاق مع الفرق", "Close with it"),
      });
      if (text === null) return;
      note = text.trim();
    }
    await step(
      "close",
      () => post("close", note ? { note } : {}),
      () => p("أُغلق الكشف.", "Statement closed."),
    );
  }

  async function reopen() {
    const text = await askText({
      title: p("فتح الكشف من جديد؟", "Open the statement again?"),
      message: p(
        "يبقى كل ما رُبط، ويمكن تعديله.",
        "Everything tied stays and can be changed.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      confirmLabel: p("فتح الكشف", "Open it"),
    });
    if (text === null) return;
    const reason = text.trim();
    if (reason.length < 3) {
      notify(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
        { tone: "error" },
      );
      return;
    }
    await step(
      "reopen",
      () => post("reopen", { reason }),
      () => p("فُتح الكشف.", "Statement opened."),
    );
  }

  async function removeStatement() {
    const sure = await askConfirm({
      title: p("حذف الكشف كله؟", "Delete the whole statement?"),
      message: p(
        "يُحذف الكشف وأسطره، ولا يتغير شيء في الدفاتر.",
        "The statement and its lines are deleted. Nothing changes in the books.",
      ),
      confirmLabel: p("حذف الكشف", "Delete it"),
      tone: "danger",
    });
    if (!sure || busy) return;
    setBusy("delete");
    try {
      await apiRequest<void>(path, { method: "DELETE" });
      notify(p("حُذف الكشف.", "Statement deleted."), { tone: "success" });
      onBack();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حذف الكشف.", "Could not delete the statement."),
        ),
      );
      setBusy(null);
    }
  }

  const entryText = (entry: BookLine) =>
    [
      sourceText(entry.sourceType, isArabic),
      memoText(entry.memo, isArabic),
      entry.reference,
    ]
      .filter(Boolean)
      .join(" · ");

  function exportLines(data: StatementDetail) {
    downloadText(
      `bank-${data.account.code}-${data.endsOn}.csv`,
      csvText(
        [
          p("التاريخ", "Date"),
          p("البيان", "Description"),
          p("المرجع", "Reference"),
          p("دخل الحساب", "In"),
          p("خرج منه", "Out"),
          p("العملة", "Currency"),
          p("ما يقابله في الدفاتر", "In the books"),
        ],
        [
          ...data.lines.map((line) => [
            line.bookedOn,
            line.description ?? "",
            line.reference ?? "",
            isOut(line.amount) ? "" : line.amount,
            isOut(line.amount) ? withoutSign(line.amount) : "",
            data.currency,
            line.matched
              ? line.entries.map(entryText).join(" + ")
              : p("غير مربوط", "Not tied"),
          ]),
          ...data.outstanding.map((entry) => [
            entry.day,
            entryText(entry),
            entry.reference ?? "",
            isOut(entry.amount) ? "" : entry.amount,
            isOut(entry.amount) ? withoutSign(entry.amount) : "",
            data.currency,
            p("في الدفاتر وليس في الكشف", "In the books, not on the statement"),
          ]),
        ],
      ),
    );
  }

  /** In or out, said in a word beside the amount and never by colour alone. */
  const signed = (amount: string, currency: string) => (
    <span className="whitespace-nowrap">
      <Amount
        className="font-bold"
        currency={currency}
        isArabic={isArabic}
        value={withoutSign(amount)}
      />
      <span
        className={`ms-1 text-xs ${isOut(amount) ? "text-rose-700" : "text-emerald-700"}`}
      >
        {isOut(amount) ? p("خرج", "out") : p("دخل", "in")}
      </span>
    </span>
  );

  return (
    <Answer isArabic={isArabic} read={read}>
      {(data) => {
        const { figures, actions } = data;
        const explained = isZero(figures.missing);
        const tied = figures.unmatchedLines === 0 && data.lines.length > 0;
        const equal = isZero(figures.difference);
        const lineColumns: DataTableColumn<StatementLine>[] = [
          {
            key: "day",
            header: p("التاريخ", "Date"),
            cell: (line) => (
              <span className="tabular-nums">
                {dayText(line.bookedOn, isArabic)}
              </span>
            ),
            sortValue: (line) => line.bookedOn,
          },
          {
            key: "text",
            header: p("في البنك", "At the bank"),
            cell: (line) => (
              <div>
                <p className="text-slate-900">
                  <bdi>
                    {line.description ??
                      p(`سطر ${line.lineNo}`, `Line ${line.lineNo}`)}
                  </bdi>
                </p>
                {line.reference && (
                  <p className="text-xs text-slate-500">
                    <bdi dir="ltr">{line.reference}</bdi>
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "amount",
            header: p("المبلغ", "Amount"),
            cell: (line) => signed(line.amount, data.currency),
            sortValue: (line) => Number(line.amount),
          },
          {
            key: "book",
            header: p("في الدفاتر", "In the books"),
            cell: (line) =>
              line.matched ? (
                <div className="space-y-0.5 text-xs text-slate-600">
                  <StatusBadge status="DONE" tone="success">
                    {p("مربوط", "Tied")}
                  </StatusBadge>
                  {line.entries.slice(0, 3).map((entry) => (
                    <p key={entry.id}>
                      <bdi>{entryText(entry)}</bdi>
                    </p>
                  ))}
                  {line.entries.length > 3 && (
                    <p>
                      {p(
                        `وغيرها: ${line.entries.length - 3}`,
                        `and ${line.entries.length - 3} more`,
                      )}
                    </p>
                  )}
                  {line.charge && (
                    <p>
                      {p("رسوم بنكية", "Bank charge")}{" "}
                      <Amount
                        currency={data.currency}
                        isArabic={isArabic}
                        value={withoutSign(line.charge.amount)}
                      />
                    </p>
                  )}
                </div>
              ) : (
                <StatusBadge status="WAITING" tone="warning">
                  {p("غير مربوط", "Not tied")}
                </StatusBadge>
              ),
          },
          {
            key: "actions",
            header: "",
            label: p("الإجراءات", "Actions"),
            align: "end",
            hidden: !actions.edit,
            cell: (line) => (
              <div className="flex flex-wrap justify-end gap-2">
                {line.matched ? (
                  <Button
                    disabled={busy !== null}
                    loading={busy === `untie:${line.id}`}
                    onClick={() => void untie(line)}
                    size="sm"
                    variant="tertiary"
                  >
                    {p("فك الربط", "Untie")}
                  </Button>
                ) : (
                  <>
                    <Button
                      disabled={busy !== null}
                      onClick={() => setOpen({ kind: "match", line })}
                      size="sm"
                    >
                      {p("ربط", "Tie")}
                    </Button>
                    <Button
                      disabled={busy !== null}
                      loading={busy === `remove:${line.id}`}
                      onClick={() => void removeLine(line)}
                      size="sm"
                      variant="tertiary"
                    >
                      {p("حذف", "Delete")}
                    </Button>
                  </>
                )}
              </div>
            ),
          },
        ];
        const bookColumns: DataTableColumn<BookLine>[] = [
          {
            key: "day",
            header: p("التاريخ", "Date"),
            cell: (entry) => (
              <div>
                <span className="tabular-nums">
                  {dayText(entry.day, isArabic)}
                </span>
                {entry.afterStatement && (
                  <p className="text-xs text-slate-500">
                    {p("بعد نهاية الكشف", "After the statement")}
                  </p>
                )}
              </div>
            ),
            sortValue: (entry) => entry.day,
          },
          {
            key: "text",
            header: p("القيد", "Entry"),
            cell: (entry) => <bdi>{entryText(entry)}</bdi>,
          },
          {
            key: "amount",
            header: p("المبلغ", "Amount"),
            cell: (entry) => signed(entry.amount, data.currency),
            sortValue: (entry) => Number(entry.amount),
          },
        ];
        const facts: [string, string, string][] = [
          [
            "opening",
            p("رصيد البداية", "Opening balance"),
            data.openingBalance,
          ],
          ["lines", p("مجموع الأسطر", "The lines"), figures.linesTotal],
          [
            "closing",
            p("رصيد النهاية", "Closing balance"),
            data.closingBalance,
          ],
          [
            "book",
            p("الدفاتر في آخر يوم", "The books on the last day"),
            figures.bookBalance,
          ],
        ];
        const checks: { key: string; done: boolean; text: string }[] = [
          {
            key: "explained",
            done: explained,
            text: explained
              ? p(
                  "أسطر الكشف تفسر رصيديه.",
                  "The lines explain the two balances.",
                )
              : p(
                  `الأسطر لا تفسر ${money(figures.missing, data.currency, isArabic)} بين الرصيدين. أضف الناقص.`,
                  `The lines leave ${money(figures.missing, data.currency, isArabic)} between the balances unexplained. Add what is missing.`,
                ),
          },
          {
            key: "tied",
            done: tied,
            text: tied
              ? p("كل سطر مربوط بقيده.", "Every line is tied to its entry.")
              : data.lines.length === 0
                ? p(
                    "لا أسطر لتُربط بقيودها بعد.",
                    "There are no lines to tie yet.",
                  )
                : p(
                    `أسطر لم تُربط بعد: ${figures.unmatchedLines}.`,
                    `Lines not tied yet: ${figures.unmatchedLines}.`,
                  ),
          },
          {
            key: "equal",
            done: equal,
            text: equal
              ? Number(data.closingBalance) === Number(figures.bookBalance)
                ? p("البنك والدفاتر متطابقان.", "The bank and the books agree.")
                : p(
                    "ما لم يُربط هنا يفسر الفرق بين البنك والدفاتر.",
                    "What is not tied here explains the gap between the bank and the books.",
                  )
              : isOut(figures.difference)
                ? p(
                    `في الدفاتر أكثر مما في البنك بمقدار ${money(withoutSign(figures.difference), data.currency, isArabic)}.`,
                    `The books say ${money(withoutSign(figures.difference), data.currency, isArabic)} more than the bank.`,
                  )
                : p(
                    `في البنك أكثر مما في الدفاتر بمقدار ${money(figures.difference, data.currency, isArabic)}.`,
                    `The bank says ${money(figures.difference, data.currency, isArabic)} more than the books.`,
                  ),
          },
        ];
        return (
          <div className="flex flex-col gap-5">
            <Panel className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {accountText(data.account, isArabic)}
                  </h2>
                  <p className="text-sm tabular-nums text-slate-500">
                    {dayText(data.startsOn, isArabic)} –{" "}
                    {dayText(data.endsOn, isArabic)}
                  </p>
                  {data.note && (
                    <p className="text-sm text-slate-600">{data.note}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {data.status === "OPEN" ? (
                    <StatusBadge status="IN_PROGRESS" tone="warning">
                      {p("مفتوح", "Open")}
                    </StatusBadge>
                  ) : (
                    <StatusBadge status="CLOSED" tone="success">
                      {p("مغلق", "Closed")}
                    </StatusBadge>
                  )}
                  <Button onClick={onBack} size="sm" variant="secondary">
                    <BackArrow />
                    {p("كل الكشوف", "Every statement")}
                  </Button>
                </div>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {facts.map(([key, label, value]) => (
                  <div className="rounded-xl bg-slate-50 p-3" key={key}>
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="mt-1 font-extrabold">
                      <Amount
                        currency={data.currency}
                        isArabic={isArabic}
                        value={value}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
              {data.status === "OPEN" ? (
                <ul
                  aria-label={p(
                    "ما بقي قبل الإغلاق",
                    "What is left to close it",
                  )}
                  className="space-y-2 text-sm"
                >
                  {checks.map((check) => (
                    <li className="flex items-start gap-2" key={check.key}>
                      <StatusBadge
                        status={check.done ? "DONE" : "WAITING"}
                        tone={check.done ? "success" : "warning"}
                      >
                        {check.done ? p("تم", "Done") : p("باقٍ", "Left")}
                      </StatusBadge>
                      <span>{check.text}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-600">
                  {data.closedAt &&
                    p(
                      `أغلقه ${personText(data.closedBy, isArabic)}، ${momentText(data.closedAt, isArabic)}.`,
                      `Closed by ${personText(data.closedBy, isArabic)}, ${momentText(data.closedAt, isArabic)}.`,
                    )}
                  {data.closeNote && ` ${data.closeNote}`}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {actions.edit && (
                  <>
                    <Button
                      disabled={busy !== null}
                      onClick={() => setOpen({ kind: "lines" })}
                    >
                      {p("إضافة أسطر", "Add lines")}
                    </Button>
                    {button("autoMatch") && figures.unmatchedLines > 0 && (
                      <Button
                        disabled={busy !== null}
                        loading={busy === "auto"}
                        onClick={() => void autoMatch()}
                        variant="secondary"
                      >
                        {p("ربط المؤكد تلقائياً", "Tie what is certain")}
                      </Button>
                    )}
                    <Button
                      disabled={busy !== null}
                      onClick={() => setOpen({ kind: "edit" })}
                      variant="secondary"
                    >
                      {p("تعديل الرصيد", "Change the balances")}
                    </Button>
                  </>
                )}
                {button("export") && data.lines.length > 0 && (
                  <Button onClick={() => exportLines(data)} variant="secondary">
                    {p("تنزيل", "Download")}
                  </Button>
                )}
                {actions.close && (
                  <Button
                    disabled={busy !== null || !explained || !tied}
                    loading={busy === "close"}
                    onClick={() => void close(data)}
                  >
                    {p("إغلاق الكشف", "Close the statement")}
                  </Button>
                )}
                {actions.reopen && (
                  <Button
                    loading={busy === "reopen"}
                    onClick={() => void reopen()}
                    variant="secondary"
                  >
                    {p("فتح الكشف من جديد", "Open it again")}
                  </Button>
                )}
                {actions.remove && (
                  <Button
                    disabled={busy !== null}
                    loading={busy === "delete"}
                    onClick={() => void removeStatement()}
                    variant="tertiary"
                  >
                    {p("حذف الكشف", "Delete the statement")}
                  </Button>
                )}
              </div>
              {error && <InlineAlert message={error} />}
            </Panel>

            <section className="space-y-3">
              <h2 className="font-extrabold text-slate-900">
                {p("أسطر الكشف", "The statement's lines")}
              </h2>
              <DataTable
                columns={lineColumns}
                empty={
                  <EmptyState
                    description={p(
                      "اكتبها واحداً واحداً، أو اختر ملف الكشف من البنك.",
                      "Write them one by one, or choose the bank's file.",
                    )}
                    icon={<AppIcon name="bank" variant="tile" />}
                    title={p("لا أسطر بعد", "No lines yet")}
                  />
                }
                isArabic={isArabic}
                label={p("أسطر الكشف", "The statement's lines")}
                pageSize={50}
                rowKey={(line) => line.id}
                rows={data.lines}
              />
            </section>

            {(data.outstanding.length > 0 || data.status === "OPEN") && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-extrabold text-slate-900">
                      {p(
                        "في الدفاتر وليس في الكشف",
                        "In the books, not on the statement",
                      )}
                    </h2>
                    <p className="text-sm text-slate-500">
                      {data.moreOutstanding
                        ? p(
                            "هذه الأقدم، وبعدها غيرها.",
                            "These are the oldest. There are more.",
                          )
                        : p(
                            "ما لم يصل البنك بعد يبقى هنا للكشف القادم.",
                            "What has not reached the bank stays here for the next statement.",
                          )}
                    </p>
                  </div>
                  {actions.edit &&
                    button("offset") &&
                    data.outstanding.length > 1 && (
                      <Button
                        disabled={busy !== null}
                        onClick={() => setOpen({ kind: "offset" })}
                        size="sm"
                        variant="secondary"
                      >
                        {p("قيود يلغي بعضها بعضاً", "Entries that cancel out")}
                      </Button>
                    )}
                </div>
                <DataTable
                  columns={bookColumns}
                  empty={
                    <EmptyState
                      icon={<AppIcon name="accounting" variant="tile" />}
                      title={p(
                        "كل ما في الدفاتر ظهر في البنك",
                        "The bank shows everything in the books",
                      )}
                    />
                  }
                  isArabic={isArabic}
                  label={p(
                    "قيود لم تظهر في الكشف",
                    "Entries not on the statement",
                  )}
                  rowKey={(entry) => entry.id}
                  rows={data.outstanding}
                />
              </section>
            )}

            {data.offsets.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-extrabold text-slate-900">
                  {p("قيود ألغى بعضها بعضاً", "Entries that cancelled out")}
                </h2>
                <ul className="space-y-2">
                  {data.offsets.map((group) => (
                    <li key={group.id}>
                      <Panel className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1 text-sm">
                          {group.entries.map((entry) => (
                            <p key={entry.id}>
                              <span className="tabular-nums">
                                {dayText(entry.day, isArabic)}
                              </span>{" "}
                              <bdi>{entryText(entry)}</bdi>{" "}
                              {signed(entry.amount, data.currency)}
                            </p>
                          ))}
                        </div>
                        {actions.edit && (
                          <Button
                            disabled={busy !== null}
                            loading={busy === `offset:${group.id}`}
                            onClick={() =>
                              void step(
                                `offset:${group.id}`,
                                () =>
                                  apiRequest<StatementDetail>(
                                    `${path}/offsets/${group.id}`,
                                    { method: "DELETE" },
                                  ),
                                () =>
                                  p(
                                    "عادت القيود إلى القائمة.",
                                    "The entries are back in the list.",
                                  ),
                              )
                            }
                            size="sm"
                            variant="tertiary"
                          >
                            {p("فك الربط", "Untie")}
                          </Button>
                        )}
                      </Panel>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {open?.kind === "lines" && (
              <LinesForm
                isArabic={isArabic}
                layout={layout}
                onAdded={() => void read.reload()}
                onClose={() => setOpen(null)}
                statement={data}
              />
            )}
            {open?.kind === "edit" && (
              <StatementEdit
                isArabic={isArabic}
                layout={layout}
                onClose={() => setOpen(null)}
                onSaved={() => {
                  setOpen(null);
                  void read.reload();
                }}
                statement={data}
              />
            )}
            {(open?.kind === "match" || open?.kind === "offset") && (
              <EntryPicker
                busy={busy !== null}
                currency={data.currency}
                entries={data.outstanding}
                entryText={entryText}
                error={error}
                isArabic={isArabic}
                line={open.kind === "match" ? open.line : null}
                offersCharge={button("bankCharge")}
                onClose={() => {
                  setError(null);
                  setOpen(null);
                }}
                onPick={async (entries, charge) => {
                  const done =
                    open.kind === "match"
                      ? await step(
                          `match:${open.line.id}:${entries.join()}:${charge}`,
                          (key) =>
                            post(
                              `lines/${open.line.id}/match`,
                              { entries, ...(charge ? { charge: true } : {}) },
                              key,
                            ),
                          () => p("رُبط السطر.", "Line tied."),
                        )
                      : await step(
                          `offset:${entries.join()}`,
                          () => post("offsets", { entries }),
                          () => p("رُبطت القيود.", "Entries tied."),
                        );
                  if (done) setOpen(null);
                }}
              />
            )}
          </div>
        );
      }}
    </Answer>
  );
}
