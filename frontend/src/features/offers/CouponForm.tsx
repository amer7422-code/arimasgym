import { useState } from "react";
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
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { readAmount } from "../targets/targetsShared";
import {
  COUPON_CODE,
  cleanCode,
  offerError,
  type Coupon,
  type CouponKind,
} from "./offersShared";

// SMALL-01: writes a coupon. One that was already used keeps its code and its discount, because the sales made with it
// say what it was; its period, its limits and where it works may still change.

export type Choice = { id: string; name: string };
type Props = {
  /** Null writes a new one. */
  coupon: Coupon | null;
  plans: Choice[];
  branches: Choice[];
  currencies: string[];
  layout: ScreenLayout;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (coupon: Coupon) => void;
};

/** A whole number above zero, an empty box for no limit, or undefined when it is neither. */
function readLimit(text: string): number | null | undefined {
  const plain = text.trim();
  if (!plain) return null;
  return /^[1-9]\d{0,5}$/.test(plain) ? Number(plain) : undefined;
}

function Chosen({
  title,
  everyText,
  choices,
  value,
  onChange,
}: {
  title: string;
  everyText: string;
  choices: Choice[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const chip = (on: boolean) =>
    `min-h-11 rounded-xl px-3 py-2 text-sm font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-semibold text-text-primary">
        {title}
      </legend>
      <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
        <button
          aria-pressed={value.length === 0}
          className={chip(value.length === 0)}
          onClick={() => onChange([])}
          type="button"
        >
          {everyText}
        </button>
        {choices.map((choice) => {
          const on = value.includes(choice.id);
          return (
            <button
              aria-pressed={on}
              className={chip(on)}
              key={choice.id}
              onClick={() =>
                onChange(
                  on
                    ? value.filter((id) => id !== choice.id)
                    : [...value, choice.id],
                )
              }
              type="button"
            >
              {choice.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function CouponForm({
  coupon,
  plans,
  branches,
  currencies,
  layout,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState({
    code: coupon?.code ?? "",
    name: coupon?.name ?? "",
    kind: coupon?.kind ?? ("PERCENT" as CouponKind),
    value: coupon?.value ?? "",
    currency: coupon?.currency ?? currencies[0] ?? "",
    startsOn: coupon?.startsOn ?? "",
    endsOn: coupon?.endsOn ?? "",
    maxUses: coupon?.maxUses ? String(coupon.maxUses) : "",
    maxPerMember: coupon
      ? coupon.maxPerMember
        ? String(coupon.maxPerMember)
        : ""
      : "1",
    planIds: coupon?.planIds ?? [],
    branchIds: coupon?.branchIds ?? [],
    combinable: coupon?.combinable ?? false,
    isActive: coupon?.isActive ?? true,
    note: coupon?.note ?? "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (next: Partial<typeof draft>) =>
    setDraft((d) => ({ ...d, ...next }));

  const used = (coupon?.uses ?? 0) > 0 || coupon?.actions.remove === false;
  const code = cleanCode(draft.code);
  const value = readAmount(draft.value);
  const maxUses = readLimit(draft.maxUses);
  const maxPerMember = readLimit(draft.maxPerMember);
  const limitText = p(
    "اكتب عدداً صحيحاً، أو اترك الخانة فارغة.",
    "Write a whole number, or leave it empty.",
  );
  const missing = {
    code: COUPON_CODE.test(code)
      ? ""
      : p(
          "من 3 إلى 24 حرفاً إنجليزياً أو رقماً، بلا مسافات.",
          "3 to 24 English letters or digits, without spaces.",
        ),
    name:
      draft.name.trim().length >= 2
        ? ""
        : p("اكتب اسماً للعرض.", "Write a name for the offer."),
    value: !value
      ? p("اكتب الخصم بالأرقام.", "Write the discount in digits.")
      : draft.kind === "PERCENT" && Number(value) > 100
        ? p("النسبة لا تزيد على 100.", "A percent is at most 100.")
        : "",
    currency:
      draft.kind === "AMOUNT" && !draft.currency
        ? p("اختر العملة.", "Choose the currency.")
        : "",
    endsOn:
      draft.startsOn && draft.endsOn && draft.startsOn > draft.endsOn
        ? p(
            "تاريخ النهاية قبل تاريخ البداية.",
            "The end is before the beginning.",
          )
        : "",
    maxUses: maxUses === undefined ? limitText : "",
    maxPerMember: maxPerMember === undefined ? limitText : "",
  };
  const complete = Object.values(missing).every((text) => text === "");
  const shown = (key: keyof typeof missing) =>
    checked && missing[key] ? missing[key] : undefined;

  async function save() {
    setChecked(true);
    if (!complete || saving) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<Coupon>(
          coupon ? `/coupons/${encodeURIComponent(coupon.id)}` : "/coupons",
          {
            method: coupon ? "PUT" : "POST",
            body: {
              code,
              name: draft.name.trim(),
              kind: draft.kind,
              value,
              currency: draft.kind === "AMOUNT" ? draft.currency : null,
              startsOn: draft.startsOn || null,
              endsOn: draft.endsOn || null,
              maxUses,
              maxPerMember,
              planIds: draft.planIds,
              branchIds: draft.branchIds,
              combinable: draft.combinable,
              isActive: draft.isActive,
              // A hidden note keeps what it held.
              note: draft.note.trim() || null,
            },
          },
        ),
      );
    } catch (reason) {
      setError(
        offerError(
          reason,
          isArabic,
          p("تعذر حفظ الكوبون.", "Could not save the coupon."),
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
      title={
        coupon
          ? p("تعديل الكوبون", "Edit coupon")
          : p("كوبون جديد", "New coupon")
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
        {used && (
          <p
            className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600"
            role="status"
          >
            {p(
              "استُخدم هذا الكوبون في بيع، فيبقى رمزه وخصمه كما هما.",
              "This coupon was used in a sale, so its code and its discount stay as they are.",
            )}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            autoCapitalize="characters"
            autoComplete="off"
            dir="ltr"
            disabled={used}
            error={shown("code")}
            label={p("رمز الكوبون", "Coupon code")}
            maxLength={40}
            name="code"
            onChange={(event) => change({ code: event.target.value })}
            required
            spellCheck={false}
            value={draft.code}
          />
          <TextField
            error={shown("name")}
            label={p("اسم العرض", "Name of the offer")}
            maxLength={120}
            name="name"
            onChange={(event) => change({ name: event.target.value })}
            required
            value={draft.name}
          />
          <SelectField
            disabled={used}
            label={p("نوع الخصم", "Kind of discount")}
            name="kind"
            onChange={(event) =>
              change({ kind: event.target.value as CouponKind })
            }
            value={draft.kind}
          >
            <option value="PERCENT">{p("نسبة مئوية", "Percent")}</option>
            <option value="AMOUNT">{p("مبلغ ثابت", "Fixed amount")}</option>
          </SelectField>
          <TextField
            disabled={used}
            error={shown("value")}
            inputMode="decimal"
            label={
              draft.kind === "PERCENT"
                ? p("الخصم (%)", "Discount (%)")
                : p("مبلغ الخصم", "Discount amount")
            }
            maxLength={15}
            name="value"
            onChange={(event) => change({ value: event.target.value })}
            required
            value={draft.value}
          />
          {draft.kind === "AMOUNT" && (
            <SelectField
              disabled={used}
              error={shown("currency")}
              helpText={p(
                "يعمل في الفروع التي تبيع بهذه العملة.",
                "It works at the branches that sell in this currency.",
              )}
              label={p("العملة", "Currency")}
              name="currency"
              onChange={(event) => change({ currency: event.target.value })}
              required
              value={draft.currency}
            >
              {[
                ...new Set(
                  draft.currency ? [...currencies, draft.currency] : currencies,
                ),
              ].map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            helpText={p("فارغ: يعمل من الآن.", "Empty: it works from now.")}
            label={p("يبدأ في", "Starts on")}
            name="startsOn"
            onChange={(event) => change({ startsOn: event.target.value })}
            type="date"
            value={draft.startsOn}
          />
          <TextField
            error={shown("endsOn")}
            helpText={p("فارغ: بلا نهاية.", "Empty: no end.")}
            label={p("آخر يوم", "Last day")}
            name="endsOn"
            onChange={(event) => change({ endsOn: event.target.value })}
            type="date"
            value={draft.endsOn}
          />
          <TextField
            error={shown("maxUses")}
            helpText={p("فارغ: بلا حد.", "Empty: no limit.")}
            inputMode="numeric"
            label={p("عدد مرات الاستخدام كلها", "Uses in all")}
            maxLength={6}
            name="maxUses"
            onChange={(event) => change({ maxUses: event.target.value })}
            value={draft.maxUses}
          />
          <TextField
            error={shown("maxPerMember")}
            helpText={p("فارغ: بلا حد.", "Empty: no limit.")}
            inputMode="numeric"
            label={p("مرات الاستخدام لكل عضو", "Uses for each member")}
            maxLength={6}
            name="maxPerMember"
            onChange={(event) => change({ maxPerMember: event.target.value })}
            value={draft.maxPerMember}
          />
        </div>
        {plans.length > 0 && (
          <Chosen
            choices={plans}
            everyText={p("كل الباقات", "Every package")}
            onChange={(planIds) => change({ planIds })}
            title={p("الباقات", "Packages")}
            value={draft.planIds}
          />
        )}
        {branches.length > 1 && (
          <Chosen
            choices={branches}
            everyText={p("كل الفروع", "Every branch")}
            onChange={(branchIds) => change({ branchIds })}
            title={p("الفروع", "Branches")}
            value={draft.branchIds}
          />
        )}
        <div>
          <SettingToggleRow
            checked={draft.combinable}
            description={p(
              "مقفل: لا يُقبل الكوبون إن خفّض البائع السعر بنفسه.",
              "Off: the coupon is refused when the seller already lowered the price.",
            )}
            isArabic={isArabic}
            label={p("يُجمع مع خصم البائع", "Comes on top of a staff discount")}
            onChange={(combinable) => change({ combinable })}
          />
          <SettingToggleRow
            checked={draft.isActive}
            isArabic={isArabic}
            label={p("الكوبون يعمل", "The coupon is on")}
            onChange={(isActive) => change({ isActive })}
          />
        </div>
        {fieldShown(layout, "note") && (
          <TextAreaField
            label={p("ملاحظة للفريق", "Note for the team")}
            maxLength={300}
            name="note"
            onChange={(event) => change({ note: event.target.value })}
            value={draft.note}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الكوبون", "Save coupon")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
