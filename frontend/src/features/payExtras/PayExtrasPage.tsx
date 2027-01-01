import { useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import { EmptyState, PageHeader } from "../../shared/ui/Primitives";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import AllowancesTab from "./AllowancesTab";
import MyPayExtras from "./MyPayExtras";
import OvertimeTab from "./OvertimeTab";
import { ALLOWANCES_HASH, PAY_EXTRAS_HASH } from "./payExtrasShared";

// PAY-EXTRAS-01: Human resources → Allowances and overtime. An employee follows their own; whoever approves overtime sees
// the branch's days, and whoever writes or approves allowances sees those. Payroll puts both on the payslip by itself. The
// rules are in Settings → Staff → Allowances and overtime, and "Customise" hides any part.

type Part = "overtime" | "allowances";
type Props = {
  isArabic: boolean;
  /** The branch's rules. */
  onOpenRules?: () => void;
  /** The parts of this page. */
  onOpenSettings?: () => void;
};

const askedPart = (): Part =>
  window.location.hash === ALLOWANCES_HASH ? "allowances" : "overtime";

export default function PayExtrasPage({
  isArabic,
  onOpenRules,
  onOpenSettings,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("payExtras");
  const [asked, setAsked] = useState<Part>(askedPart);
  // A decision in the list can change the reader's own card.
  const [changes, setChanges] = useState(0);
  const changed = () => setChanges((count) => count + 1);

  useEffect(() => {
    const follow = () => setAsked(askedPart());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const overtime = auth.hasPermission("overtime.approve");
  const allowances =
    auth.hasPermission("allowance.record") ||
    auth.hasPermission("allowance.approve");
  const part: Part | null =
    overtime && (asked === "overtime" || !allowances)
      ? "overtime"
      : allowances
        ? "allowances"
        : null;

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <>
            {onOpenRules && (
              <Button onClick={onOpenRules} variant="secondary">
                {p(
                  "إعدادات البدلات والإضافي",
                  "Allowance and overtime settings",
                )}
              </Button>
            )}
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("تخصيص الصفحة", "Customise the page")}
              </Button>
            )}
          </>
        }
        description={p(
          "بدلات ثابتة تدخل الراتب كل شهر، وساعات إضافية من الحضور تُصرف بعد موافقة المدير.",
          "Fixed allowances that join the salary every month, and extra hours from the attendance that are paid once a manager approves them.",
        )}
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="payExtras"
        title={p("البدلات والإضافي", "Allowances and overtime")}
      />

      {isShown(layout, "columns", "mine") && (
        <MyPayExtras isArabic={isArabic} key={changes} />
      )}

      {part && !branchId && (
        <EmptyState
          description={p(
            "لكل فرع بدلاته وإضافيه بعملته.",
            "Each branch has its own, in its currency.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      )}
      {part && branchId && (
        <>
          {overtime && allowances && (
            <Tabs
              idBase="pay-extras"
              items={[
                { id: "overtime", label: p("العمل الإضافي", "Overtime") },
                {
                  id: "allowances",
                  label: p("البدلات الثابتة", "Fixed allowances"),
                },
              ]}
              label={p("أقسام الصفحة", "Parts of the page")}
              onChange={(id: Part) => {
                setAsked(id);
                window.location.hash =
                  id === "allowances" ? ALLOWANCES_HASH : PAY_EXTRAS_HASH;
              }}
              value={part}
            />
          )}
          <TabPanel idBase="pay-extras" value={part}>
            {part === "overtime" ? (
              <OvertimeTab
                branchId={branchId}
                isArabic={isArabic}
                layout={layout}
                onChanged={changed}
                onOpenRules={onOpenRules}
              />
            ) : (
              <AllowancesTab
                branchId={branchId}
                isArabic={isArabic}
                layout={layout}
                onChanged={changed}
                onOpenRules={onOpenRules}
              />
            )}
          </TabPanel>
        </>
      )}
    </div>
  );
}
