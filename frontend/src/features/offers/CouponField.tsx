import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";
import {
  cleanCode,
  localeOf,
  offerError,
  problemText,
  type CouponCheck,
} from "./offersShared";

// SMALL-01: the coupon code in a sale. The server says what it takes off this price, or why it may not; the sale asks it
// again and takes the coupon under a lock, so this is only what the seller sees.

/** EMPTY: no code. WAIT: not answered yet. NO: refused. YES: accepted. UNKNOWN: it could not be checked, so the sale itself decides. */
export type CouponAnswer = {
  state: "EMPTY" | "WAIT" | "NO" | "YES" | "UNKNOWN";
  check: CouponCheck | null;
};
export const NO_COUPON: CouponAnswer = { state: "EMPTY", check: null };
export const couponStops = (answer: CouponAnswer): boolean =>
  answer.state === "WAIT" || answer.state === "NO";

type Props = {
  branchId: string;
  planId: string;
  /** Left out while the member is being added. */
  memberId?: string;
  /** What staff charge before the coupon; left out, the package's own price. */
  price?: string;
  code: string;
  disabled?: boolean;
  isArabic: boolean;
  onCode: (code: string) => void;
  onAnswer: (answer: CouponAnswer) => void;
};

export default function CouponField({
  branchId,
  planId,
  memberId,
  price,
  code,
  disabled = false,
  isArabic,
  onCode,
  onAnswer,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [answer, setAnswer] = useState<CouponAnswer>(NO_COUPON);
  const [message, setMessage] = useState<string | null>(null);
  const report = useRef(onAnswer);
  report.current = onAnswer;
  const wanted = cleanCode(code);

  useEffect(() => {
    const tell = (next: CouponAnswer, text: string | null = null) => {
      setAnswer(next);
      setMessage(text);
      report.current(next);
    };
    if (!wanted || !planId) {
      tell(NO_COUPON);
      return undefined;
    }
    let active = true;
    tell({ state: "WAIT", check: null });
    const timer = window.setTimeout(() => {
      apiRequest<CouponCheck>("/coupons/check", {
        method: "POST",
        body: {
          code: wanted,
          branchId,
          planId,
          ...(memberId ? { memberId } : {}),
          ...(price ? { price } : {}),
        },
      })
        .then((check) => {
          if (!active) return;
          if (check.problem)
            tell({ state: "NO", check }, problemText(check.problem, isArabic));
          else tell({ state: "YES", check });
        })
        .catch((reason: unknown) => {
          if (active)
            tell(
              { state: "UNKNOWN", check: null },
              offerError(
                reason,
                isArabic,
                isArabic
                  ? "تعذر التحقق من الكوبون."
                  : "Could not check the coupon.",
              ),
            );
        });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [wanted, branchId, planId, memberId, price, isArabic]);

  const check = answer.check;
  const money = (value: string) =>
    formatCurrency(value, check?.currency ?? "", localeOf(isArabic));
  return (
    <div className="block space-y-1.5" data-testid="coupon-field">
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold">
          {p("رمز الكوبون (اختياري)", "Coupon code (optional)")}
        </span>
        <input
          autoCapitalize="characters"
          autoComplete="off"
          className="form-control"
          dir="ltr"
          disabled={disabled}
          maxLength={40}
          name="couponCode"
          onChange={(event) => onCode(event.target.value)}
          spellCheck={false}
          value={code}
        />
      </label>
      {answer.state === "WAIT" && (
        <p className="text-xs text-slate-500" role="status">
          {p("جارٍ التحقق من الكوبون…", "Checking the coupon…")}
        </p>
      )}
      {answer.state === "YES" && check?.discount && (
        <p className="text-xs font-bold text-emerald-700" role="status">
          {check.name ? `${check.name} · ` : ""}
          {p("الخصم", "Discount")} {money(check.discount)} ·{" "}
          {p("السعر بعده", "Price after it")} {money(check.finalPrice)}
        </p>
      )}
      {message && (
        <p
          className={`text-xs font-bold ${answer.state === "NO" ? "text-rose-700" : "text-amber-700"}`}
          role="alert"
        >
          {message}
        </p>
      )}
    </div>
  );
}
