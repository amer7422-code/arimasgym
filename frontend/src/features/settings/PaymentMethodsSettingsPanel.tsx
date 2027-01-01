import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  PAYMENT_WAYS,
  type PaymentWayRule,
  type PaymentWaysAnswer,
} from "../../shared/paymentWays";
import { AppIcon } from "../../shared/ui/AppIcon";
import { Button, SelectField } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";

// SMALL-01: Settings → Finance → Payment methods (payment.methods.manage). Per branch: which of the four ways are on, and
// whether a payment that is not cash needs its reference number. It covers money taken from members: collecting, selling
// a package, the shop and the bookings. Refunds, expenses and salaries keep their own forms.
type Props = { isArabic: boolean };

const HINTS: Record<PaymentWayRule["method"], [string, string]> = {
  CASH: [
    "يدخل درج الفرع، ويحتاج درجاً مفتوحاً.",
    "It goes into the branch's drawer, which must be open.",
  ],
  CARD: ["جهاز البطاقات في الفرع.", "The card machine at the branch."],
  BANK_TRANSFER: [
    "تحويل إلى حساب النادي.",
    "A transfer to the club's account.",
  ],
  MOBILE_WALLET: ["محفظة على الهاتف.", "A wallet on the phone."],
};

const REFUSALS: [string, string][] = [
  ["Keep at least one way of paying on", "اترك طريقة واحدة على الأقل تعمل."],
];

export default function PaymentMethodsSettingsPanel({ isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<PaymentWayRule[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textOf = useCallback(
    (reason: unknown, fallback: string): string => {
      if (!(reason instanceof ApiError || reason instanceof Error))
        return fallback;
      const known = REFUSALS.find(([start]) =>
        reason.message.startsWith(start),
      );
      return known && isArabic ? known[1] : reason.message;
    },
    [isArabic],
  );

  const show = (answer: PaymentWaysAnswer) => {
    setDraft(answer.methods);
    setCanManage(answer.actions.manage);
  };

  useEffect(() => {
    if (!branchId) return undefined;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<PaymentWaysAnswer>(`/payment-methods${query({ branchId })}`)
      .then((answer) => {
        if (active) show(answer);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            textOf(
              reason,
              isArabic
                ? "تعذر تحميل طرق الدفع."
                : "Could not load the payment methods.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic, textOf]);

  const change = (
    method: PaymentWayRule["method"],
    next: Partial<PaymentWayRule>,
  ) =>
    setDraft((rules) =>
      rules
        ? rules.map((rule) =>
            rule.method === method ? { ...rule, ...next } : rule,
          )
        : rules,
    );

  const noneOn = draft !== null && !draft.some((rule) => rule.enabled);

  async function save() {
    if (!draft || !branchId || noneOn) return;
    setSaving(true);
    setError(null);
    try {
      show(
        await apiRequest<PaymentWaysAnswer>("/payment-methods", {
          method: "PUT",
          body: { branchId, methods: draft },
        }),
      );
      notify(p("حُفظت طرق الدفع.", "Payment methods saved."), {
        tone: "success",
      });
    } catch (reason) {
      setError(
        textOf(
          reason,
          p("تعذر حفظ طرق الدفع.", "Could not save the payment methods."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="payment-methods-settings"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="paymentMethods"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="payment-methods-settings">
            {p("طرق الدفع", "Payment methods")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "ما يظهر للموظف حين يستلم مبلغاً من عضو، في كل فرع.",
              "What staff see when they take money from a member, at each branch.",
            )}
          </p>
        </div>
      </header>
      {auth.branches.length > 1 && (
        <SelectField
          disabled={saving}
          label={p("الفرع", "Branch")}
          name="branchId"
          onChange={(event) => setBranchId(event.target.value)}
          value={branchId ?? ""}
        >
          {auth.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </SelectField>
      )}
      {error && <InlineAlert message={error} />}
      {!draft && !error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {draft && (
        <>
          <div>
            {PAYMENT_WAYS.map((method) => {
              const rule = draft.find((one) => one.method === method);
              if (!rule) return null;
              return (
                <SettingToggleRow
                  checked={rule.enabled}
                  description={HINTS[method][isArabic ? 0 : 1]}
                  disabled={!canManage || saving}
                  isArabic={isArabic}
                  key={method}
                  label={paymentMethod(method, isArabic).name}
                  onChange={(enabled) => change(method, { enabled })}
                >
                  {method !== "CASH" && (
                    <SettingToggleRow
                      checked={rule.referenceRequired}
                      description={p(
                        "لا تُسجَّل الدفعة بدونه.",
                        "The payment is not recorded without it.",
                      )}
                      disabled={!canManage || saving}
                      isArabic={isArabic}
                      label={p(
                        "رقم المرجع مطلوب",
                        "The reference number is required",
                      )}
                      onChange={(referenceRequired) =>
                        change(method, { referenceRequired })
                      }
                    />
                  )}
                </SettingToggleRow>
              );
            })}
          </div>
          {noneOn && (
            <p className="text-sm font-bold text-rose-700" role="alert">
              {p(
                "اترك طريقة واحدة على الأقل تعمل.",
                "Keep at least one way of paying on.",
              )}
            </p>
          )}
          <p className="text-sm text-slate-500">
            {p(
              "إيقاف طريقة لا يغيّر الدفعات السابقة، ويعود المبلغ المسترد بالطريقة التي دُفع بها.",
              "Switching a way off changes no earlier payment, and a refund goes back the way it was paid.",
            )}
          </p>
          {canManage && (
            <Button
              disabled={noneOn}
              loading={saving}
              onClick={() => void save()}
            >
              {p("حفظ طرق الدفع", "Save the payment methods")}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
