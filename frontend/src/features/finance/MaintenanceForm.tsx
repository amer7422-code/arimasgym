import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { accountingError, dayText } from "../accounting/accountingShared";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { money } from "../targets/targetsShared";
import type {
  Asset,
  AssetDetail,
  AssetExpense,
  AssetOptions,
  Maintenance,
} from "./assetsShared";

// FIN-PAGES-01: a repair or a service: when it began, when the asset came back, when it is due again, and the expense that paid for it.
type Props = {
  asset: Asset;
  /** Null writes a new one. */
  maintenance: Maintenance | null;
  options: AssetOptions;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function MaintenanceForm({
  asset,
  maintenance,
  options,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState({
    startsOn: maintenance?.startsOn ?? options.today,
    endedOn: maintenance ? (maintenance.endedOn ?? options.today) : "",
    nextOn: maintenance?.nextOn ?? "",
    note: maintenance?.note ?? "",
    expenseId: maintenance?.expense?.id ?? "",
  });
  const [expenses, setExpenses] = useState<AssetExpense[]>([]);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef<{ body: string; key: string } | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const canChoose = options.can.fromExpense;
  useEffect(() => {
    if (!canChoose) return;
    let active = true;
    apiRequest<AssetExpense[]>(
      `/assets/expenses${query({ branchId: options.branchId, use: "MAINTENANCE" })}`,
    )
      .then((list) => {
        if (active) setExpenses(list);
      })
      // The expense is only a link to it: without the list the maintenance is written all the same.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [canChoose, options.branchId]);

  const missing = {
    startsOn:
      draft.startsOn >= asset.acquiredOn && draft.startsOn <= options.today
        ? ""
        : p(
            "اختر يوماً بين الشراء واليوم.",
            "Choose a day between buying it and today.",
          ),
    endedOn:
      !draft.endedOn ||
      (draft.endedOn >= draft.startsOn && draft.endedOn <= options.today)
        ? ""
        : p(
            "اختر يوماً بين البداية واليوم.",
            "Choose a day between the start and today.",
          ),
    nextOn:
      !draft.nextOn || draft.nextOn > (draft.endedOn || draft.startsOn)
        ? ""
        : p("اختر يوماً بعد هذه الصيانة.", "Choose a day after this one."),
    note:
      draft.note.trim().length >= 3
        ? ""
        : p("اكتب ما جرى إصلاحه.", "Write what was done."),
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || saving) return;
    const path = `/assets/${encodeURIComponent(asset.id)}/maintenance`;
    setSaving(true);
    setError(null);
    try {
      if (maintenance)
        await apiRequest<AssetDetail>(
          `${path}/${encodeURIComponent(maintenance.id)}`,
          {
            method: "PATCH",
            body: {
              ...(draft.endedOn ? { endedOn: draft.endedOn } : {}),
              nextOn: draft.nextOn || null,
              ...(canChoose ? { expenseId: draft.expenseId || null } : {}),
            },
          },
        );
      else {
        const body = {
          startsOn: draft.startsOn,
          note: draft.note.trim(),
          ...(draft.endedOn ? { endedOn: draft.endedOn } : {}),
          ...(draft.nextOn ? { nextOn: draft.nextOn } : {}),
          ...(draft.expenseId ? { expenseId: draft.expenseId } : {}),
        };
        const text = JSON.stringify(body);
        if (sent.current?.body !== text)
          sent.current = { body: text, key: newIdempotencyKey() };
        await apiRequest<AssetDetail>(path, {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        });
      }
      notify(p("حُفظت الصيانة.", "Maintenance saved."), { tone: "success" });
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الصيانة.", "Could not save the maintenance."),
        ),
      );
      setSaving(false);
    }
  }

  const linked = maintenance?.expense;
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p(`صيانة: ${asset.name}`, `Maintenance: ${asset.name}`)}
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
        {maintenance ? (
          <p className="text-sm font-bold">{maintenance.note}</p>
        ) : (
          <TextAreaField
            error={shown("note")}
            label={p("ما الصيانة", "What was done")}
            maxLength={500}
            name="note"
            onChange={(event) => change({ note: event.target.value })}
            required
            value={draft.note}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            disabled={maintenance !== null}
            error={shown("startsOn")}
            label={p("بدأت في", "Began on")}
            max={options.today}
            min={asset.acquiredOn}
            name="startsOn"
            onChange={(event) => change({ startsOn: event.target.value })}
            required
            type="date"
            value={draft.startsOn}
          />
          <TextField
            error={shown("endedOn")}
            helpText={p(
              "اتركه فارغاً ما دام الأصل في الصيانة.",
              "Leave it empty while it is being repaired.",
            )}
            label={p("انتهت في", "Ended on")}
            max={options.today}
            min={draft.startsOn || undefined}
            name="endedOn"
            onChange={(event) => change({ endedOn: event.target.value })}
            type="date"
            value={draft.endedOn}
          />
          <TextField
            error={shown("nextOn")}
            helpText={p(
              "يذكّر به التنبيه حين يحين.",
              "The bell says so when it comes.",
            )}
            label={p("الصيانة القادمة", "Next one")}
            min={draft.endedOn || draft.startsOn || undefined}
            name="nextOn"
            onChange={(event) => change({ nextOn: event.target.value })}
            type="date"
            value={draft.nextOn}
          />
          {canChoose && (
            <SelectField
              helpText={p(
                "يُسجَّل المبلغ في صفحة المصروفات، ويُربط هنا.",
                "The amount is recorded on the expenses page and only linked here.",
              )}
              label={p("مصروفها", "Its expense")}
              name="expenseId"
              onChange={(event) => change({ expenseId: event.target.value })}
              value={draft.expenseId}
            >
              <option value="">{p("غير مرتبط", "Not linked")}</option>
              {linked && !expenses.some((one) => one.id === linked.id) && (
                <option value={linked.id}>{linked.expenseNo}</option>
              )}
              {expenses.map((one) => (
                <option key={one.id} value={one.id}>
                  {[
                    one.expenseNo,
                    dayText(one.spentOn, isArabic),
                    one.payee ?? one.category,
                    money(one.amount, one.currency, isArabic),
                  ].join(" · ")}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
