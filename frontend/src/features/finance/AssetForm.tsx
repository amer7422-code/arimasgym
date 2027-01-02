import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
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
import { Stepper } from "../../shared/ui/Stepper";
import { notify } from "../../shared/ui/Toast";
import { accountingError, dayText } from "../accounting/accountingShared";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { cents, money, readAmount, say } from "../targets/targetsShared";
import {
  SOURCES,
  SOURCE_KEYS,
  named,
  suggestedLoss,
  type Asset,
  type AssetExpense,
  type AssetOptions,
  type AssetSource,
} from "./assetsShared";
import { readMoney } from "./bankShared";

// FIN-PAGES-01: a new asset, or the description of one that is here. What it cost and the day it was bought never change afterwards: a
// mistake in them is taken back and written again.
type Props = {
  /** Null adds one. */
  asset: Asset | null;
  options: AssetOptions;
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};
const MOST_MONTHS = 600;

export default function AssetForm({
  asset,
  options,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const sources = SOURCE_KEYS.filter(
    (source) => source !== "EXPENSE" || options.can.fromExpense,
  );
  const [draft, setDraft] = useState({
    source: asset?.source ?? sources[0] ?? ("OWNED" as AssetSource),
    expenseId: asset?.expense?.id ?? "",
    name: asset?.name ?? "",
    categoryId: asset?.category.id ?? "",
    quantity: asset?.quantity ?? 1,
    serialNo: asset?.serialNo ?? "",
    location: asset?.location ?? "",
    supplierId: asset?.supplier?.id ?? "",
    cost: asset?.cost ?? "",
    residual: asset?.residual ?? "0",
    acquiredOn: asset?.acquiredOn ?? options.today,
    /** Empty: nobody has written how long it is used. */
    lifeMonths: asset?.lifeMonths ? String(asset.lifeMonths) : "",
    note: asset?.note ?? "",
  });
  /** What an older asset had lost; null follows the suggestion. */
  const [lost, setLost] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<AssetExpense[] | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef<{ body: string; key: string } | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const wantsExpenses = asset === null && draft.source === "EXPENSE";
  useEffect(() => {
    if (!wantsExpenses || expenses) return;
    let active = true;
    apiRequest<AssetExpense[]>(
      `/assets/expenses${query({ branchId: options.branchId, use: "ASSET" })}`,
    )
      .then((list) => {
        if (active) setExpenses(list);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            accountingError(
              reason,
              isArabic,
              isArabic
                ? "تعذر تحميل المصروفات."
                : "Could not load the expenses.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [wantsExpenses, expenses, options.branchId, isArabic]);

  // A kind that was switched off stays on the assets that have it.
  const categories =
    asset && !options.categories.some((one) => one.id === asset.category.id)
      ? [
          { ...asset.category, lifeMonths: null, isActive: false },
          ...options.categories,
        ]
      : options.categories;
  const expense = expenses?.find((one) => one.id === draft.expenseId);
  const cost = readAmount(draft.cost);
  const residual = readMoney(draft.residual || "0");
  const life = draft.lifeMonths === "" ? null : Number(draft.lifeMonths);
  const suggestion =
    cost && residual !== null
      ? suggestedLoss({
          cost,
          residual,
          lifeMonths: life,
          inUseFrom: draft.acquiredOn || options.today,
          today: options.today,
        })
      : "0.00";
  const asksLost = asset === null && draft.source !== "EXPENSE";
  const opening = asksLost ? readMoney(lost ?? suggestion) : "0";
  const tooMuch =
    asset === null && cost && residual !== null && opening !== null
      ? cents(residual) + cents(opening) > cents(cost)
      : false;
  const badAmount = p(
    "اكتب المبلغ بالأرقام، مثل 1500 أو 1500.50.",
    "Enter the amount in digits, like 1500 or 1500.50.",
  );
  const needs = (key: string, value: string, text: string) =>
    fieldRequired(layout, key) && !value.trim() ? text : "";
  const missing = {
    expenseId:
      wantsExpenses && !draft.expenseId
        ? p("اختر المصروف.", "Choose the expense.")
        : "",
    name:
      draft.name.trim().length >= 2
        ? ""
        : p("اكتب اسم الأصل.", "Write the asset's name."),
    categoryId: draft.categoryId ? "" : p("اختر النوع.", "Choose the kind."),
    cost:
      asset !== null ||
      (cost && !(expense && cents(cost) > cents(expense.left)))
        ? ""
        : cost
          ? p(
              "أكبر مما بقي من هذا المصروف.",
              "More than is left of this expense.",
            )
          : badAmount,
    residual:
      residual === null
        ? badAmount
        : tooMuch
          ? p(
              "ما يبقى وما فُقد معاً أكبر من التكلفة.",
              "What stays and what is lost together are more than the cost.",
            )
          : "",
    opening: opening === null ? badAmount : "",
    acquiredOn:
      asset !== null || (draft.acquiredOn && draft.acquiredOn <= options.today)
        ? ""
        : p("اختر يوماً حتى اليوم.", "Choose a day up to today."),
    lifeMonths:
      life === null ||
      (Number.isInteger(life) && life >= 1 && life <= MOST_MONTHS)
        ? ""
        : p("من شهر إلى 600 شهر.", "From 1 to 600 months."),
    serialNo: needs(
      "serialNo",
      draft.serialNo,
      p("اكتب الرقم التسلسلي.", "Write the serial number."),
    ),
    location: needs(
      "location",
      draft.location,
      p("اكتب مكانه.", "Write where it stands."),
    ),
    supplierId: needs(
      "supplier",
      draft.supplierId,
      p("اختر المورد.", "Choose the supplier."),
    ),
    note: needs("note", draft.note, p("اكتب ملاحظة.", "Write a note.")),
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  function chooseExpense(id: string) {
    const one = expenses?.find((item) => item.id === id);
    change({
      expenseId: id,
      ...(one
        ? {
            cost: one.left,
            acquiredOn: one.spentOn,
            ...(draft.name.trim() || !one.note
              ? {}
              : { name: one.note.slice(0, 120) }),
          }
        : {}),
    });
  }
  function chooseCategory(id: string) {
    const one = options.categories.find((item) => item.id === id);
    change({
      categoryId: id,
      // The years of the kind, unless somebody wrote others for this asset.
      ...(asset === null && one?.lifeMonths
        ? { lifeMonths: String(one.lifeMonths) }
        : {}),
    });
  }

  async function save() {
    setChecked(true);
    if (!complete || saving || residual === null || opening === null) return;
    const text = (key: string, value: string) =>
      fieldShown(layout, key) ? value.trim() : undefined;
    const described = {
      name: draft.name.trim(),
      categoryId: draft.categoryId,
      quantity: draft.quantity,
      residual,
      serialNo: text("serialNo", draft.serialNo),
      location: text("location", draft.location),
      note: text("note", draft.note),
    };
    setSaving(true);
    setError(null);
    try {
      if (asset) {
        await apiRequest<Asset>(`/assets/${encodeURIComponent(asset.id)}`, {
          method: "PATCH",
          body: {
            ...described,
            // A kind that is off is refused when it is sent, even unchanged.
            ...(draft.categoryId === asset.category.id
              ? { categoryId: undefined }
              : {}),
            ...(fieldShown(layout, "supplier")
              ? { supplierId: draft.supplierId || null }
              : {}),
            lifeMonths: life,
          },
        });
        notify(p("حُفظت بيانات الأصل.", "Asset saved."), { tone: "success" });
      } else {
        const body = {
          branchId: options.branchId,
          source: draft.source,
          ...described,
          cost,
          acquiredOn: draft.acquiredOn,
          ...(draft.source === "EXPENSE"
            ? { expenseId: draft.expenseId }
            : { openingDepreciation: opening }),
          ...(fieldShown(layout, "supplier") && draft.supplierId
            ? { supplierId: draft.supplierId }
            : {}),
          ...(life ? { lifeMonths: life } : {}),
        };
        const key = JSON.stringify(body);
        if (sent.current?.body !== key)
          sent.current = { body: key, key: newIdempotencyKey() };
        await apiRequest<Asset>("/assets", {
          method: "POST",
          body,
          headers: { "Idempotency-Key": sent.current.key },
        });
        notify(p("أُضيف الأصل.", "Asset added."), { tone: "success" });
      }
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الأصل.", "Could not save the asset."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        asset
          ? p("تعديل الأصل", "Change the asset")
          : p("أصل جديد", "New asset")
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
      >
        {error && <InlineAlert message={error} />}
        {!asset && (
          <SelectField
            helpText={say(SOURCES[draft.source].help, isArabic)}
            label={p("من أين جاء", "Where it came from")}
            name="source"
            onChange={(event) =>
              change({
                source: event.target.value as AssetSource,
                expenseId: "",
              })
            }
            value={draft.source}
          >
            {sources.map((source) => (
              <option key={source} value={source}>
                {say(SOURCES[source], isArabic)}
              </option>
            ))}
          </SelectField>
        )}
        {wantsExpenses && (
          <SelectField
            error={shown("expenseId")}
            helpText={
              expenses?.length === 0
                ? p(
                    `لا مصروف معتمد يصلح أصلاً. الحد الأدنى ${money(options.assetMinCost, options.currency, isArabic)}.`,
                    `No approved expense can become an asset. The least is ${money(options.assetMinCost, options.currency, isArabic)}.`,
                  )
                : undefined
            }
            label={p("المصروف", "The expense")}
            name="expenseId"
            onChange={(event) => chooseExpense(event.target.value)}
            required
            value={draft.expenseId}
          >
            <option value="">
              {expenses
                ? p("اختر المصروف", "Choose the expense")
                : p("جارٍ التحميل…", "Loading…")}
            </option>
            {expenses?.map((one) => (
              <option key={one.id} value={one.id}>
                {[
                  one.expenseNo,
                  dayText(one.spentOn, isArabic),
                  one.category,
                  one.payee,
                  money(one.left, one.currency, isArabic),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </SelectField>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            error={shown("name")}
            label={p("اسم الأصل", "Name")}
            maxLength={120}
            name="name"
            onChange={(event) => change({ name: event.target.value })}
            required
            value={draft.name}
          />
          <SelectField
            error={shown("categoryId")}
            label={p("النوع", "Kind")}
            name="categoryId"
            onChange={(event) => chooseCategory(event.target.value)}
            required
            value={draft.categoryId}
          >
            <option value="">{p("اختر النوع", "Choose the kind")}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {named(category, isArabic)}
              </option>
            ))}
          </SelectField>
          {!asset && (
            <>
              <TextField
                error={shown("cost")}
                helpText={p("لكل القطع معاً.", "For all the pieces together.")}
                inputMode="decimal"
                label={p(
                  `التكلفة (${options.currency})`,
                  `Cost (${options.currency})`,
                )}
                name="cost"
                onChange={(event) => change({ cost: event.target.value })}
                required
                value={draft.cost}
              />
              <TextField
                error={shown("acquiredOn")}
                label={p("تاريخ الشراء", "Bought on")}
                max={options.today}
                name="acquiredOn"
                onChange={(event) => change({ acquiredOn: event.target.value })}
                required
                type="date"
                value={draft.acquiredOn}
              />
            </>
          )}
          <label className="grid content-start gap-1.5 text-sm">
            <span className="font-semibold">{p("العدد", "Quantity")}</span>
            <Stepper>
              <input
                className="form-control tabular-nums"
                max={10000}
                min={1}
                name="quantity"
                onChange={(event) =>
                  change({
                    quantity: Math.min(
                      10000,
                      Math.max(1, Math.trunc(Number(event.target.value) || 1)),
                    ),
                  })
                }
                type="number"
                value={draft.quantity}
              />
            </Stepper>
          </label>
          <TextField
            error={shown("lifeMonths")}
            helpText={p(
              "بالأشهر، مثل 60 لخمس سنوات. اتركها فارغة إن لم تُعرف، فلا يُهلك الأصل حتى تُكتب.",
              "In months, like 60 for five years. Left empty, the asset loses no value until it is written.",
            )}
            inputMode="numeric"
            label={p("مدة الاستخدام", "How long it is used")}
            name="lifeMonths"
            onChange={(event) =>
              change({
                lifeMonths: event.target.value.replace(/[^\d]/g, ""),
              })
            }
            value={draft.lifeMonths}
          />
          <TextField
            error={shown("residual")}
            helpText={p(
              "ما يُتوقع أن يُباع به في نهاية المدة. صفر إن لم يبقَ له ثمن.",
              "What it should still sell for at the end. Zero when nothing is left.",
            )}
            inputMode="decimal"
            label={p(
              `القيمة المتبقية (${options.currency})`,
              `Value at the end (${options.currency})`,
            )}
            name="residual"
            onChange={(event) => change({ residual: event.target.value })}
            value={draft.residual}
          />
          {asksLost && (
            <TextField
              error={shown("opening")}
              helpText={p(
                "محسوب من مدة الاستخدام حتى نهاية الشهر السابق، ويمكن تغييره.",
                "Worked out from how long it is used, up to the end of last month. You can change it.",
              )}
              inputMode="decimal"
              label={p(
                `الإهلاك حتى الآن (${options.currency})`,
                `Lost so far (${options.currency})`,
              )}
              name="openingDepreciation"
              onChange={(event) => setLost(event.target.value)}
              value={lost ?? suggestion}
            />
          )}
          {fieldShown(layout, "location") && (
            <TextField
              error={shown("location")}
              label={p("المكان", "Place")}
              maxLength={120}
              name="location"
              onChange={(event) => change({ location: event.target.value })}
              required={fieldRequired(layout, "location")}
              value={draft.location}
            />
          )}
          {fieldShown(layout, "serialNo") && (
            <TextField
              error={shown("serialNo")}
              label={p("الرقم التسلسلي", "Serial number")}
              maxLength={80}
              name="serialNo"
              onChange={(event) => change({ serialNo: event.target.value })}
              required={fieldRequired(layout, "serialNo")}
              value={draft.serialNo}
            />
          )}
          {fieldShown(layout, "supplier") && (
            <SelectField
              error={shown("supplierId")}
              label={p("المورد", "Supplier")}
              name="supplierId"
              onChange={(event) => change({ supplierId: event.target.value })}
              required={fieldRequired(layout, "supplier")}
              value={draft.supplierId}
            >
              <option value="">{p("غير محدد", "Not said")}</option>
              {asset?.supplier &&
                !options.suppliers.some(
                  (one) => one.id === asset.supplier?.id,
                ) && (
                  <option value={asset.supplier.id}>
                    {asset.supplier.name}
                  </option>
                )}
              {options.suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        {fieldShown(layout, "note") && (
          <TextAreaField
            error={shown("note")}
            label={p("ملاحظة", "Note")}
            maxLength={500}
            name="note"
            onChange={(event) => change({ note: event.target.value })}
            required={fieldRequired(layout, "note")}
            value={draft.note}
          />
        )}
        {asset && (
          <p className="text-sm text-text-secondary">
            {p(
              "مدة الاستخدام والقيمة المتبقية تسريان من الشهر القادم، ولا تغيّران شهراً سُجّل.",
              "The length of use and the value at the end count from the next month. No posted month changes.",
            )}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {asset ? p("حفظ", "Save") : p("إضافة الأصل", "Add the asset")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
