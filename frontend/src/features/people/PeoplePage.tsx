import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button } from "../../shared/ui/Controls";
import { EmptyState, PageHeader } from "../../shared/ui/Primitives";
import AnnouncementsTab from "./AnnouncementsTab";
import DocumentsTab from "./DocumentsTab";
import HiringTab from "./HiringTab";
import TrainingTab from "./TrainingTab";
import WarningsTab from "./WarningsTab";

// HR-PEOPLE-09: HR → Staff affairs, for the branch in view: vacancies and applicants, the staff's papers, warnings,
// training and announcements. Linked to the rest of the app: hiring opens the add-staff page or makes an employee file,
// each employee's file shows their papers, warnings and training, every person sees their own on "My attendance", and
// what waits raises the bell. Settings → Staff and permissions → Customise staff affairs hides any part.

type View = "hiring" | "documents" | "warnings" | "training" | "announcements";
type Props = { isArabic: boolean; onOpenSettings?: () => void };

const VIEWS: Record<View, { ar: string; en: string }> = {
  hiring: { ar: "التوظيف", en: "Hiring" },
  documents: { ar: "المستندات", en: "Documents" },
  warnings: { ar: "الإنذارات", en: "Warnings" },
  training: { ar: "التدريب", en: "Training" },
  announcements: { ar: "الإعلانات", en: "Announcements" },
};
const VIEW_KEYS = Object.keys(VIEWS) as View[];

export default function PeoplePage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("people");
  const can: Record<View, boolean> = {
    hiring: auth.hasPermission("hr.hiring.read"),
    documents: auth.hasPermission("hr.documents.read"),
    warnings: auth.hasPermission("hr.warnings.read"),
    training: auth.hasPermission("hr.training.read"),
    announcements: auth.hasPermission("hr.announcements.manage"),
  };
  const views = VIEW_KEYS.filter(
    (key) => can[key] && isShown(layout, "columns", key),
  );
  const [chosen, setChosen] = useState<View>("hiring");
  const view = views.includes(chosen) ? chosen : views[0];

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          onOpenSettings && (
            <Button onClick={onOpenSettings} variant="secondary">
              {p("تخصيص الصفحة", "Customise the page")}
            </Button>
          )
        }
        description={p(
          "التوظيف ومستندات الموظفين وإنذاراتهم وتدريبهم وإعلاناتهم في هذا الفرع.",
          "Hiring, staff documents, warnings, training and announcements at this branch.",
        )}
        eyebrow={p("الموارد البشرية", "Human resources")}
        icon="people"
        title={p("شؤون الموظفين", "Staff affairs")}
      />

      {!branchId ? (
        <EmptyState
          description={p(
            "لكل فرع وظائفه وموظفوه.",
            "Each branch has its own vacancies and staff.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : !view ? (
        <EmptyState
          description={p(
            "أجزاء الصفحة مخفية من الإعدادات أو تحتاج صلاحية.",
            "The parts of this page are hidden in Settings or need a permission.",
          )}
          icon={<AppIcon name="people" variant="tile" />}
          title={p("لا شيء متاح هنا", "Nothing is open here")}
        />
      ) : (
        <>
          <div
            aria-label={p("العرض", "View")}
            className="view-switch flex w-fit flex-wrap rounded-lg border border-slate-200 p-1"
            role="group"
          >
            {views.map((key) => (
              <button
                aria-pressed={view === key}
                className={`rounded-md px-3 py-1 text-xs font-bold ${view === key ? "bg-slate-900 text-white" : "text-slate-600"}`}
                key={key}
                onClick={() => setChosen(key)}
                type="button"
              >
                {isArabic ? VIEWS[key].ar : VIEWS[key].en}
              </button>
            ))}
          </div>

          {view === "hiring" && (
            <HiringTab
              branchId={branchId}
              isArabic={isArabic}
              key={branchId}
              layout={layout}
            />
          )}
          {view === "documents" && (
            <DocumentsTab
              branchId={branchId}
              canManage={auth.hasPermission("hr.documents.manage")}
              isArabic={isArabic}
              key={branchId}
              layout={layout}
            />
          )}
          {view === "warnings" && (
            <WarningsTab
              branchId={branchId}
              canIssue={
                auth.hasPermission("hr.warnings.manage") &&
                isShown(layout, "buttons", "issueWarning")
              }
              isArabic={isArabic}
              key={branchId}
              layout={layout}
            />
          )}
          {view === "training" && (
            <TrainingTab
              branchId={branchId}
              canAssign={
                auth.hasPermission("hr.training.manage") &&
                isShown(layout, "buttons", "assignTraining")
              }
              canManage={auth.hasPermission("hr.training.manage")}
              isArabic={isArabic}
              key={branchId}
            />
          )}
          {view === "announcements" && (
            <AnnouncementsTab
              branchId={branchId}
              branchName={
                auth.branches.find((b) => b.id === branchId)?.name ?? ""
              }
              canPublish={isShown(layout, "buttons", "publish")}
              isArabic={isArabic}
              key={branchId}
            />
          )}
        </>
      )}
    </div>
  );
}
