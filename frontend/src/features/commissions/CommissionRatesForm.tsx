import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  Button,
  CheckboxField,
  SelectField,
  TextField,
} from "../../shared/ui/Controls";
import IconFrame from "../../shared/ui/IconFrame";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { Monogram } from "../../shared/ui/Shapes";
import { query } from "../hr/hrShared";
import { branchWords, monthText, shiftMonth } from "../targets/targetsShared";
import {
  commissionError,
  readPercent,
  readSessionAmount,
  type CommissionRates,
  type RatesView,
} from "./commissionsShared";

// COMM-01: the rates of a branch from one month on, and the people who have others. Everything starts off; a field left
// empty pays nothing for the branch, and the branch's own rate for a person. A month that is over keeps its rates.
type Props = {
  branchId: string;
  branchName: string;
  month: string;
  /** Nobody writes their own exception. */
  me: string | null;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};
const PERCENTS = ["subscriptions", "renewals", "shop", "services"] as const;
type Percent = (typeof PERCENTS)[number];
type Draft = { active: boolean } & Record<Percent | "sessionAmount", string>;

const textOf = (value: string | null | undefined) =>
  value ? value.replace(/\.?0+$/, "") || "0" : "";
const draftOf = (rates: RatesView | null, active = true): Draft => ({
  active: rates?.active ?? active,
  subscriptions: textOf(rates?.subscriptions),
  renewals: textOf(rates?.renewals),
  shop: textOf(rates?.shop),
  services: textOf(rates?.services),
  sessionAmount: textOf(rates?.sessionAmount),
});
const BLANK: Draft = draftOf(null);

const valuesOf = (draft: Draft) => ({
  active: draft.active,
  subscriptions: readPercent(draft.subscriptions) ?? null,
  renewals: readPercent(draft.renewals) ?? null,
  shop: readPercent(draft.shop) ?? null,
  services: readPercent(draft.services) ?? null,
  sessionAmount: readSessionAmount(draft.sessionAmount) ?? null,
});
const wrong = (draft: Draft) =>
  PERCENTS.some((key) => readPercent(draft[key]) === undefined) ||
  readSessionAmount(draft.sessionAmount) === undefined;
const empty = (draft: Draft) =>
  [...PERCENTS, "sessionAmount" as const].every(
    (key) => draft[key].trim() === "",
  );

export default function CommissionRatesForm({
  branchId,
  branchName,
  month: opened,
  me,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [month, setMonth] = useState(opened);
  const [data, setData] = useState<CommissionRates | null>(null);
  const [branch, setBranch] = useState<Draft>(BLANK);
  // Whoever has an exception, in the order shown.
  const [people, setPeople] = useState<Record<string, Draft>>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const [refused, setRefused] = useState(0);
  // On a phone the save button is a screen below the first field, so the refusal takes the person to it.
  useEffect(() => {
    if (refused > 0)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [refused]);

  const load = useCallback(async () => {
    const mine = ++version.current;
    setData(null);
    setError(null);
    setChecked(false);
    try {
      const answer = await apiRequest<CommissionRates>(
        `/commissions/rates${query({ branchId, month })}`,
      );
      if (mine !== version.current) return;
      setData(answer);
      setBranch(draftOf(answer.branch));
      setPeople(
        Object.fromEntries(
          answer.people.flatMap((one) =>
            one.rates ? [[one.user.id, draftOf(one.rates)]] : [],
          ),
        ),
      );
      setRemoved([]);
    } catch (reason) {
      if (mine === version.current)
        setError(
          commissionError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل النسب." : "Could not load the rates.",
          ),
        );
    }
  }, [branchId, month, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const currency = data?.currency ?? "";
  const nothingPaid =
    branch.active &&
    empty(branch) &&
    !Object.values(people).some((one) => one.active && !empty(one));
  // What is switched off is hidden, so a slip in it stops nobody: it is saved empty.
  const mistakes =
    branch.active &&
    (wrong(branch) ||
      Object.values(people).some((one) => one.active && wrong(one)));

  async function save() {
    setChecked(true);
    if (mistakes) setRefused((times) => times + 1);
    if (!data || saving || mistakes || nothingPaid) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/commissions/rates", {
        method: "PUT",
        body: {
          branchId,
          month,
          branch: valuesOf(branch),
          people: [
            ...Object.entries(people)
              .filter(([id]) => id !== me)
              .map(([userId, one]) => ({
                userId,
                // Left empty, an exception is no exception.
                ...valuesOf(one),
              })),
            ...removed
              .filter((id) => id !== me)
              .map((userId) => ({ userId, ...valuesOf(BLANK) })),
          ],
        },
      });
      onSaved();
    } catch (reason) {
      setError(
        commissionError(
          reason,
          isArabic,
          p("تعذر حفظ النسب.", "Could not save the rates."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const labels: Record<Percent, string> = {
    subscriptions: p("الاشتراكات الجديدة %", "New subscriptions %"),
    renewals: p("التجديدات %", "Renewals %"),
    shop: p("المتجر %", "Shop %"),
    services: p("الخدمات %", "Services %"),
  };
  const fields = (
    key: string,
    draft: Draft,
    write: (change: Partial<Draft>) => void,
    fallback: Draft | null,
  ) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {PERCENTS.map((one) => (
        <TextField
          error={
            checked && readPercent(draft[one]) === undefined
              ? p("رقم من 0 إلى 100.", "A number from 0 to 100.")
              : undefined
          }
          inputMode="decimal"
          key={one}
          label={labels[one]}
          name={`${one}-${key}`}
          onChange={(event) => write({ [one]: event.target.value })}
          placeholder={fallback ? fallback[one] || "0" : "0"}
          value={draft[one]}
        />
      ))}
      <TextField
        error={
          checked && readSessionAmount(draft.sessionAmount) === undefined
            ? p("مبلغ مثل 50.", "An amount like 50.")
            : undefined
        }
        inputMode="decimal"
        label={p(
          `كل جلسة مدرب (${currency})`,
          `Each trainer session (${currency})`,
        )}
        name={`session-${key}`}
        onChange={(event) => write({ sessionAmount: event.target.value })}
        placeholder={fallback ? fallback.sessionAmount || "0" : "0"}
        value={draft.sessionAmount}
      />
    </div>
  );

  const months = data
    ? Array.from({ length: 13 }, (_, index) =>
        shiftMonth(data.firstMonth, index),
      )
    : [month];
  const free =
    data?.people.filter(
      (one) => one.earns && !people[one.user.id] && one.user.id !== me,
    ) ?? [];
  const nameOf = (id: string) =>
    data?.people.find((one) => one.user.id === id)?.user.name ??
    p("بلا اسم", "No name");

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("نسب العمولة", "Commission rates")}
      wide
    >
      <form
        className="space-y-4"
        noValidate
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && (
          <InlineAlert
            action={
              !data && (
                <Button
                  onClick={() => void load()}
                  size="sm"
                  variant="secondary"
                >
                  {p("إعادة المحاولة", "Try again")}
                </Button>
              )
            }
            message={error}
          />
        )}
        <SelectField
          helpText={p(
            "تبقى حتى تكتب غيرها لشهر بعده. ما بيع قبل أول شهر عمولة لا عمولة عليه.",
            "They hold until you write others for a later month. What was sold before the first month of commissions earns none.",
          )}
          label={p("تسري من شهر", "From the month of")}
          name="month"
          onChange={(event) => setMonth(event.target.value)}
          value={month}
        >
          {months.map((one) => (
            <option key={one} value={one}>
              {monthText(one, isArabic)}
            </option>
          ))}
        </SelectField>
        {!data ? (
          !error && <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        ) : (
          <>
            {data.later.length > 0 && (
              <p className="rounded-2xl bg-slate-50 p-3 text-sm">
                {p(
                  `كُتبت نسب أخرى تبدأ من: ${data.later.map((one) => monthText(one, true)).join("، ")}.`,
                  `Other rates are written from: ${data.later.map((one) => monthText(one, false)).join(", ")}.`,
                )}
              </p>
            )}
            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-3 sm:p-4">
              <legend className="sr-only">
                {branchWords(branchName, isArabic)}
              </legend>
              <div className="flex flex-wrap items-center gap-3">
                <IconFrame name="branches" size="sm" />
                <span className="min-w-0 flex-1 font-bold">
                  {branchWords(branchName, isArabic)}
                </span>
              </div>
              <CheckboxField
                checked={branch.active}
                helpText={p(
                  "عند الإيقاف لا يكسب أحد في الفرع عمولة من هذا الشهر.",
                  "Off: nobody at the branch earns a commission from this month on.",
                )}
                label={p("العمولات تعمل", "Commissions are on")}
                name="active-branch"
                onChange={(event) =>
                  setBranch((old) => ({ ...old, active: event.target.checked }))
                }
                role="switch"
              />
              {branch.active &&
                fields(
                  "branch",
                  branch,
                  (change) => setBranch((old) => ({ ...old, ...change })),
                  null,
                )}
              {branch.active &&
                !data.renewalsMarked &&
                branch.renewals.trim() !== "" && (
                  <p className="text-sm text-slate-600">
                    {p(
                      "تمييز التجديدات متوقف في إعدادات الاشتراكات، فيُحسب كل اشتراك بنسبة الاشتراكات الجديدة حتى تشغّله.",
                      "Marking renewals is off in the subscription settings, so every subscription earns the new subscriptions' rate until you turn it on.",
                    )}
                  </p>
                )}
              {checked && nothingPaid && (
                <p className="text-sm font-semibold text-danger" role="alert">
                  {p(
                    "اكتب نسبة واحدة على الأقل، أو أوقف العمولات.",
                    "Write one rate at least, or switch commissions off.",
                  )}
                </p>
              )}
            </fieldset>

            {branch.active && (
              <div className="space-y-3">
                <h3 className="font-bold">
                  {p("نسب خاصة بموظف", "Rates of one person")}
                </h3>
                {Object.entries(people).map(([id, draft]) => (
                  <fieldset
                    className="space-y-3 rounded-2xl border border-slate-200 p-3 sm:p-4"
                    disabled={id === me}
                    key={id}
                  >
                    <legend className="sr-only">{nameOf(id)}</legend>
                    <div className="flex flex-wrap items-center gap-3">
                      <Monogram id={id} name={nameOf(id)} />
                      <span className="min-w-0 flex-1 font-bold">
                        {nameOf(id)}
                      </span>
                      {id !== me && (
                        <Button
                          onClick={() => {
                            setPeople((old) =>
                              Object.fromEntries(
                                Object.entries(old).filter(
                                  ([key]) => key !== id,
                                ),
                              ),
                            );
                            setRemoved((old) => [...old, id]);
                          }}
                          size="sm"
                          variant="secondary"
                        >
                          {p("العودة إلى نسب الفرع", "Back to the branch's rates")}
                        </Button>
                      )}
                    </div>
                    {id === me && (
                      <p className="text-sm text-slate-600">
                        {p(
                          "لا يكتب أحد عمولته بنفسه.",
                          "Nobody sets their own commission.",
                        )}
                      </p>
                    )}
                    <CheckboxField
                      checked={draft.active}
                      label={p("العمولة تعمل لهذا الموظف", "Earns commissions")}
                      name={`active-${id}`}
                      onChange={(event) => {
                        const active = event.target.checked;
                        setPeople((old) => ({
                          ...old,
                          [id]: { ...draft, active },
                        }));
                      }}
                      role="switch"
                    />
                    {draft.active &&
                      fields(
                        id,
                        draft,
                        (change) =>
                          setPeople((old) => ({
                            ...old,
                            [id]: { ...(old[id] ?? draft), ...change },
                          })),
                        branch,
                      )}
                  </fieldset>
                ))}
                {free.length > 0 && (
                  <SelectField
                    helpText={p(
                      "اترك أي خانة فارغة ليبقى على نسبة الفرع فيها.",
                      "Leave any field empty to keep the branch's rate for it.",
                    )}
                    label={p(
                      "إضافة موظف بنسب خاصة",
                      "Add somebody with other rates",
                    )}
                    name="add-person"
                    onChange={(event) => {
                      const id = event.target.value;
                      if (!id) return;
                      setPeople((old) => ({ ...old, [id]: BLANK }));
                      setRemoved((old) => old.filter((one) => one !== id));
                    }}
                    value=""
                  >
                    <option value="">
                      {p("اختر موظفاً", "Choose somebody")}
                    </option>
                    {free.map((one) => (
                      <option key={one.user.id} value={one.user.id}>
                        {one.user.name ?? p("بلا اسم", "No name")}
                      </option>
                    ))}
                  </SelectField>
                )}
              </div>
            )}
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button disabled={!data} loading={saving} type="submit">
            {p("حفظ النسب", "Save the rates")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
