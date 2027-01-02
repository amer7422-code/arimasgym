import { useMemo, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { Button } from "../../shared/ui/Controls";
import { EmptyState, PageHeader, Panel } from "../../shared/ui/Primitives";
import { PhoneCall } from "../../shared/ui/solidGlyphs";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import ContactLog from "./ContactLog";
import { goToSalesTeam } from "../salesTeam/salesTeamLinks";
import OnTimeTab from "./OnTimeTab";
import StageFunnelTab from "./StageFunnelTab";
import StepsTab from "./StepsTab";
import TemplatesTab from "./TemplatesTab";
import { FOLLOW_UP_WORKERS, textValues } from "./followUpShared";

// FOLLOW-UP-01: Club → Calls and follow-up. What was said to whom, the ready texts, the steps, who keeps to the days, and how
// leads move from a stage to the next. The contacts themselves are recorded on the leads, in the member's file and in the
// follow-up list. Settings can hide each tab, and the role decides who sees it.

type Tab = "log" | "templates" | "steps" | "onTime" | "funnel";
type Props = { isArabic: boolean; onOpenSettings?: () => void };
const goTo = (hash: string) => {
  window.location.hash = hash;
};

export default function CallsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const layout = useScreenLayout("followUp");
  const [chosen, setChosen] = useState<Tab>("log");
  const works = FOLLOW_UP_WORKERS.some((code) => auth.hasPermission(code));
  const reports = auth.hasPermission("followup.report.view");
  const manages = auth.hasPermission("followup.settings.manage");

  const tabs: { id: Tab; label: string; allowed: boolean }[] = [
    { id: "log", label: p("السجل", "Log"), allowed: works },
    {
      id: "templates",
      label: p("النصوص الجاهزة", "Ready texts"),
      allowed: works || auth.hasPermission("followup.template.manage"),
    },
    {
      id: "steps",
      label: p("خطوات المتابعة", "Follow-up steps"),
      allowed: works || manages,
    },
    {
      id: "onTime",
      label: p("الالتزام", "On time"),
      allowed: works || reports,
    },
    {
      id: "funnel",
      label: p("قمع المبيعات", "Sales funnel"),
      allowed: reports,
    },
  ];
  const open = tabs.filter(
    (tab) => tab.allowed && isShown(layout, "columns", tab.id),
  );
  const tab = open.find((one) => one.id === chosen)?.id ?? open[0]?.id;

  const branchId = auth.branchId;
  const branch = auth.branches.find((one) => one.id === branchId)?.name ?? "";
  const staff = auth.user?.fullName || (isArabic ? "سارة" : "Sara");
  const example = useMemo(
    () => textValues(isArabic ? "أحمد علي" : "Adam Ali", staff, branch),
    [isArabic, staff, branch],
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          <>
            {auth.hasPermission("lead.manage") && (
              <Button onClick={() => goTo("#/leads")} variant="secondary">
                {p("العملاء المحتملون", "Leads")}
              </Button>
            )}
            {auth.hasPermission("member.followup.manage") && (
              <Button
                onClick={() => goTo("#/club/follow-ups")}
                variant="secondary"
              >
                {p("متابعات الأعضاء", "Member follow-ups")}
              </Button>
            )}
            {auth.hasPermission("sales.team.read") && (
              <Button onClick={goToSalesTeam} variant="secondary">
                {p("فريق المبيعات", "Sales team")}
              </Button>
            )}
            {onOpenSettings && (
              <Button onClick={onOpenSettings} variant="secondary">
                {p("الإعدادات", "Settings")}
              </Button>
            )}
          </>
        }
        description={p(
          "كل اتصال ورسالة وزيارة بنتيجتها، والنصوص والخطوات التي تساعد الفريق على المتابعة.",
          "Every call, message and visit with what came of it, and the texts and steps that help the team follow up.",
        )}
        icon="calls"
        title={p("المكالمات والمتابعة", "Calls and follow-up")}
      />
      {!tab || !branchId ? (
        <EmptyState
          icon={<PhoneCall className="h-6 w-6" />}
          title={
            branchId
              ? p(
                  "لا أجزاء ظاهرة في هذه الصفحة",
                  "No part of this page is shown",
                )
              : p("اختر الفرع أولاً", "Choose a branch first")
          }
        />
      ) : (
        <Panel className="flex flex-col gap-5">
          <Tabs
            idBase="calls"
            items={open}
            label={p(
              "أجزاء المكالمات والمتابعة",
              "Parts of calls and follow-up",
            )}
            onChange={setChosen}
            value={tab}
          />
          <TabPanel idBase="calls" value={tab}>
            {tab === "log" && (
              <ContactLog branchId={branchId} isArabic={isArabic} />
            )}
            {tab === "templates" && (
              <TemplatesTab example={example} isArabic={isArabic} />
            )}
            {tab === "steps" && (
              <StepsTab
                branchId={branchId}
                isArabic={isArabic}
                manages={manages}
                works={works}
              />
            )}
            {tab === "onTime" && (
              <OnTimeTab branchId={branchId} isArabic={isArabic} />
            )}
            {tab === "funnel" && (
              <StageFunnelTab branchId={branchId} isArabic={isArabic} />
            )}
          </TabPanel>
        </Panel>
      )}
    </div>
  );
}
