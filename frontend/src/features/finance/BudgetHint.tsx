import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { query } from "../hr/hrShared";
import { money } from "../targets/targetsShared";
import { leftAfter, type Budgets } from "./budgetsShared";
import { isOut, withoutSign } from "./bankShared";

// FIN-PAGES-01: inside the expense form, for whoever may read budgets: what the month of the receipt has left for this category once
// the expense is counted. It says so and stops nothing. A month that could not be read shows nothing.
type Props = {
  branchId: string;
  categoryId: string;
  /** The day on the receipt: the expense counts in its month. */
  spentOn: string;
  /** Null until it is a whole amount. */
  amount: string | null;
  isArabic: boolean;
};

export default function BudgetHint({
  branchId,
  categoryId,
  spentOn,
  amount,
  isArabic,
}: Props) {
  const auth = useAuth();
  const layout = useScreenLayout("budgets");
  const month = spentOn.slice(0, 7);
  const wanted =
    auth.hasPermission("budget.read") &&
    isShown(layout, "columns", "expenseForm") &&
    month.length === 7;
  const [data, setData] = useState<Budgets | null>(null);

  useEffect(() => {
    if (!wanted) return;
    let active = true;
    setData(null);
    apiRequest<Budgets>(`/budgets${query({ branchId, month })}`)
      .then((loaded) => {
        if (active) setData(loaded);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [branchId, month, wanted]);

  if (!wanted || !data) return null;
  const row = data.rows.find((one) => one.category.id === categoryId);
  const left = leftAfter(row, amount);
  if (left === null) return null;
  const over = isOut(left);
  const value = money(withoutSign(left), data.currency, isArabic);
  const text = isArabic
    ? over
      ? `يتجاوز ميزانية الفئة هذا الشهر بمقدار ${value}. يمكنك تسجيله.`
      : `${amount ? "يبقى بعده" : "الباقي"} من ميزانية الفئة هذا الشهر ${value}.`
    : over
      ? `This goes over the category's budget for the month by ${value}. You can still record it.`
      : `${value} ${amount ? "would be left" : "is left"} of the category's budget for the month.`;
  return (
    <p
      className={`text-sm ${over ? "font-bold text-amber-700" : "text-text-secondary"}`}
      role="status"
    >
      {text}
    </p>
  );
}
