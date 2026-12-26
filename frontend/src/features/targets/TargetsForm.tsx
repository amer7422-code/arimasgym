import { useMemo, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import {
  Button,
  SelectField,
  TextField,
} from "../../shared/ui/Controls";
import IconFrame from "../../shared/ui/IconFrame";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import {
  COUNTS,
  COUNT_KEYS,
  branchWords,
  cents,
  fromCents,
  money,
  monthText,
  readAmount,
  say,
  targetError,
  type Counts,
  type TargetRow,
  type Targets,
} from "./targetsShared";

// TARGETS-01: one month's targets in one window: the branch's, then each seller's, with what they sold the month before.
// Only what changed is sent. An empty amount takes a target off.
type Props = {
  data: Targets;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (data: Targets) => void;
};
type Draft = { amount: string; counts: Counts; note: string };
/** What the server gets for one row: a target, or null to take it off. */
type Entry = {
  sellerId: string | null;
  amount: string | null;
  counts?: Counts;
  note?: string | null;
};

const keyOf = (row: TargetRow) => row.seller?.id ?? "branch";
const draftOf = (row: TargetRow): Draft => ({
  amount: row.target?.amount.replace(/\.00$/, "") ?? "",
  counts: row.target?.counts ?? "ALL",
  note: row.target?.note ?? "",
});

export default function TargetsForm({
  data,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const rows = useMemo(
    () => [
      ...(data.branch ? [data.branch] : []),
      ...data.sellers
        .filter((row) => row.sells || row.target)
        .sort((a, b) =>
          (a.seller?.name ?? "").localeCompare(b.seller?.name ?? "", "ar"),
        ),
    ],
    [data],
  );
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(rows.map((row) => [keyOf(row), draftOf(row)])),
  );
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const write = (key: string, change: Partial<Draft>) =>
    setDrafts((all) => {
      const old = all[key];
      return old ? { ...all, [key]: { ...old, ...change } } : all;
    });
  const wrong = (draft: Draft | undefined) =>
    Boolean(draft?.amount.trim()) && readAmount(draft?.amount ?? "") === null;

  // What the sellers have together beside what the branch has, while it is being written.
  const together = rows.reduce((sum, row) => {
    const amount = row.seller && readAmount(drafts[keyOf(row)]?.amount ?? "");
    return amount ? sum + cents(amount) : sum;
  }, 0);
  const ofBranch = cents(readAmount(drafts.branch?.amount ?? "") ?? "0");

  async function save() {
    setChecked(true);
    if (saving || rows.some((row) => wrong(drafts[keyOf(row)]))) return;
    const targets = rows.flatMap((row): Entry[] => {
      const draft = drafts[keyOf(row)];
      if (!draft) return [];
      const amount = readAmount(draft.amount);
      const sellerId = row.seller?.id ?? null;
      if (amount === null) return row.target ? [{ sellerId, amount: null }] : [];
      const note = draft.note.trim() || null;
      const same =
        row.target &&
        cents(row.target.amount) === cents(amount) &&
        row.target.counts === draft.counts &&
        row.target.note === note;
      return same ? [] : [{ sellerId, amount, counts: draft.counts, note }];
    });
    if (targets.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Targets>("/targets", {
          method: "PUT",
          body: { branchId: data.branchId, month: data.month, targets },
        }),
      );
    } catch (reason) {
      setError(
        targetError(
          reason,
          isArabic,
          p("تعذر حفظ الأهداف.", "Could not save the targets."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(
        `أهداف ${monthText(data.month, true)}`,
        `Targets for ${monthText(data.month, false)}`,
      )}
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <p className="text-sm text-slate-500">
          {p(
            `المبالغ بعملة الفرع (${data.currency}). اترك المبلغ فارغاً لمن لا هدف له.`,
            `Amounts are in the branch's currency (${data.currency}). Leave the amount empty for whoever has no target.`,
          )}
        </p>
        {rows.map((row) => {
          const key = keyOf(row);
          const draft = drafts[key];
          if (!draft) return null;
          const name = row.seller
            ? (row.seller.name ?? p("بلا اسم", "No name"))
            : branchWords(data.branchName, isArabic);
          return (
            <fieldset
              className="space-y-3 rounded-2xl border border-slate-200 p-3 sm:p-4"
              key={key}
            >
              <legend className="sr-only">{name}</legend>
              <div className="flex flex-wrap items-center gap-3">
                {row.seller ? (
                  <Monogram id={row.seller.id} name={name} />
                ) : (
                  <IconFrame name="branches" size="sm" />
                )}
                <span className="min-w-0 flex-1 font-bold">{name}</span>
                <span className="text-xs text-slate-500">
                  {p("الشهر السابق: ", "Month before: ")}
                  <bdi className="tabular-nums">
                    {money(row.previous.sold, row.currency, isArabic)}
                  </bdi>
                  {row.previous.target && (
                    <>
                      {p(" من ", " of ")}
                      <bdi className="tabular-nums">
                        {money(row.previous.target, row.currency, isArabic)}
                      </bdi>
                    </>
                  )}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  error={
                    checked && wrong(draft)
                      ? p(
                          "اكتب مبلغاً أكبر من صفر، مثل 50000.",
                          "Write an amount above zero, like 50000.",
                        )
                      : undefined
                  }
                  inputMode="decimal"
                  label={p("الهدف", "Target")}
                  name={`amount-${key}`}
                  onChange={(event) => write(key, { amount: event.target.value })}
                  value={draft.amount}
                />
                {fieldShown(layout, "counts") && (
                  <SelectField
                    label={p("ما يُحسب", "What counts")}
                    name={`counts-${key}`}
                    onChange={(event) =>
                      write(key, { counts: event.target.value as Counts })
                    }
                    value={draft.counts}
                  >
                    {COUNT_KEYS.map((one) => (
                      <option key={one} value={one}>
                        {say(COUNTS[one], isArabic)}
                      </option>
                    ))}
                  </SelectField>
                )}
              </div>
              {fieldShown(layout, "note") && draft.amount.trim() !== "" && (
                <TextField
                  helpText={
                    row.seller
                      ? p("يقرؤها صاحب الهدف.", "Whoever has the target reads it.")
                      : undefined
                  }
                  label={p("ملاحظة", "Note")}
                  maxLength={300}
                  name={`note-${key}`}
                  onChange={(event) => write(key, { note: event.target.value })}
                  value={draft.note}
                />
              )}
            </fieldset>
          );
        })}
        {data.branch && together > 0 && (
          <p className="text-sm font-semibold" role="status">
            {p("أهداف البائعين معاً: ", "The sellers together: ")}
            <bdi className="tabular-nums">
              {money(fromCents(together), data.currency, isArabic)}
            </bdi>
            {ofBranch > 0 && (
              <>
                {p(" من هدف الفرع ", " of the branch's ")}
                <bdi className="tabular-nums">
                  {money(fromCents(ofBranch), data.currency, isArabic)}
                </bdi>
              </>
            )}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الأهداف", "Save the targets")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
