import { useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { BackChevron } from "../../shared/ui/DirectionIcons";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
} from "../../shared/ui/Primitives";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import { Lock } from "../../shared/ui/solidGlyphs";
import { query } from "../hr/hrShared";
import ScheduleView from "./ScheduleView";
import TrainerProfileTab from "./TrainerProfileTab";
import TrainerReportTab from "./TrainerReportTab";
import type { TrainerFile } from "./trainerFile";
import { useTrainerPart } from "./useTrainerPart";

// TRN-FILE-01: one trainer's page (#/hr/trainers/<id>): their file, their schedule and their monthly report. Managers
// open any trainer of the branch; a trainer opens their own. Settings > Customise the trainers page hides a part.
type Tab = "profile" | "schedule" | "report";
type Props = { trainerId: string; isArabic: boolean };
const TAB_KEYS: Tab[] = ["profile", "schedule", "report"];

export default function TrainerFilePage({ trainerId, isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("trainers");
  const tabs = TAB_KEYS.filter((key) => isShown(layout, "columns", key));
  const [chosen, setChosen] = useState<Tab>("profile");
  const tab = tabs.includes(chosen) ? chosen : tabs[0];
  const part = useTrainerPart<TrainerFile>(
    branchId
      ? `/trainers/${encodeURIComponent(trainerId)}/file${query({ branchId })}`
      : null,
    isArabic,
  );
  const file = part.data;
  const seesList =
    auth.hasPermission("subscription.edit") &&
    auth.hasPermission("member.read");

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <a
            className="secondary-button"
            href={seesList ? "#/hr/trainers" : "#/hr/trainer"}
          >
            <BackChevron />
            {seesList
              ? p("كل المدربين", "Every trainer")
              : p("مساحة المدرب", "Trainer workspace")}
          </a>
        }
        description={p(
          "التخصص والشهادات، وجدول الجلسات، وتقرير الشهر.",
          "Speciality and certificates, the sessions' schedule, and the month's report.",
        )}
        eyebrow={p("ملف المدرب", "Trainer file")}
        icon="trainerWorkspace"
        title={file?.trainer.name ?? p("ملف المدرب", "Trainer file")}
      />
      {file && !file.trainer.available && (
        <StatusBadge tone="warning">
          {p("لم يعد مدرباً في هذا الفرع", "No longer a trainer at this branch")}
        </StatusBadge>
      )}
      {part.error && (
        <InlineAlert
          action={
            <Button onClick={part.reload} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={part.error}
        />
      )}
      {!file && part.loading && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}
      {file && branchId && !tab && (
        <EmptyState
          description={p(
            "كل أجزاء الملف مخفية من الإعدادات.",
            "Every part of the file is hidden in Settings.",
          )}
          icon={<Lock className="h-6 w-6" />}
          title={p("لا شيء متاح هنا", "Nothing is open here")}
        />
      )}
      {file && branchId && tab && (
        <>
          <Tabs
            idBase="trainer-file"
            items={[
              {
                id: "profile",
                label: p("الملف", "File"),
                hidden: !tabs.includes("profile"),
              },
              {
                id: "schedule",
                label: p("الجدول", "Schedule"),
                hidden: !tabs.includes("schedule"),
              },
              {
                id: "report",
                label: p("التقرير الشهري", "Monthly report"),
                hidden: !tabs.includes("report"),
              },
            ]}
            label={p("أجزاء ملف المدرب", "Parts of the file")}
            onChange={setChosen}
            value={tab}
          />
          <TabPanel idBase="trainer-file" value={tab}>
            {tab === "profile" && (
              <TrainerProfileTab
                file={file}
                isArabic={isArabic}
                layout={layout}
                onSaved={part.reload}
              />
            )}
            {tab === "schedule" && (
              <ScheduleView
                branchId={branchId}
                isArabic={isArabic}
                layout={layout}
                trainerId={trainerId}
              />
            )}
            {tab === "report" && (
              <TrainerReportTab
                branchId={branchId}
                isArabic={isArabic}
                layout={layout}
                trainerId={trainerId}
              />
            )}
          </TabPanel>
        </>
      )}
    </div>
  );
}
