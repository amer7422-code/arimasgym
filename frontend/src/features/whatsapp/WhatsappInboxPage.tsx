import { useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
  Panel,
} from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import { useLoaded } from "../followUp/useLoaded";
import { query } from "../hr/hrShared";
import InboxThread from "./InboxThread";
import {
  contactName,
  inboxError,
  lastLine,
  whenText,
  type InboxConversation,
  type InboxList,
  type InboxView,
} from "./inboxShared";

// WA-010: Marketing → WhatsApp inbox. What members and leads write to the club's numbers, and the answers. The list and the
// conversation stand side by side on a computer and one after the other on a phone.

type Props = { isArabic: boolean; onOpenSettings?: () => void };
const TYPING_MS = 300;

export default function WhatsappInboxPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("whatsappInbox");
  const [view, setView] = useState<InboxView>("waiting");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, TYPING_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const list = useLoaded<InboxList>(
    branchId
      ? `/whatsapp/inbox${query({ branchId, view, search: search || undefined, page: page > 1 ? String(page) : undefined })}`
      : null,
    isArabic,
    p("تعذر تحميل المحادثات.", "Could not load the conversations."),
    inboxError,
  );
  const data = list.data;
  const managesSettings = auth.hasPermission("whatsapp.settings.manage");
  const toSettings = () => {
    window.location.hash = "#/marketing/whatsapp/settings";
  };

  const tabs: { id: InboxView; label: string; count?: number }[] = [
    {
      id: "waiting",
      label: p("تنتظر الرد", "Waiting"),
      count: data?.counts.waiting,
    },
    {
      id: "mine",
      label: p("لي", "Mine"),
      count: data?.counts.mine,
    },
    { id: "open", label: p("مفتوحة", "Open") },
    { id: "closed", label: p("مغلقة", "Closed") },
  ];

  const nothing = search
    ? {
        title: p("لا نتائج", "Nothing found"),
        description: p(
          "ابحث باسم أو رقم هاتف أو رقم عضوية.",
          "Search by a name, a phone number or a member number.",
        ),
      }
    : {
        waiting: {
          title: p("لا أحد ينتظر الرد", "Nobody is waiting"),
          description: p(
            "تظهر هنا كل رسالة جديدة حتى يرد عليها أحد الفريق.",
            "Each new message shows here until somebody on the team answers it.",
          ),
        },
        mine: {
          title: p("لا محادثات مسندة إليك", "Nothing was given to you"),
          description: p(
            "تُسند المحادثة إليك من داخلها.",
            "A conversation is given to you from inside it.",
          ),
        },
        open: {
          title: p("لا محادثات مفتوحة", "No open conversations"),
          description: p(
            "تبدأ المحادثة عندما يكتب أحد إلى رقم النادي.",
            "One starts when somebody writes to the club's number.",
          ),
        },
        closed: {
          title: p("لا محادثات مغلقة", "No closed conversations"),
          description: p(
            "إن كتب صاحب محادثة مغلقة من جديد تُفتح وحدها.",
            "A closed one opens by itself when its contact writes again.",
          ),
        },
      }[view];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          <>
            {managesSettings && (
              <Button onClick={toSettings} variant="secondary">
                {p("إعدادات الصندوق", "Inbox settings")}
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
          "رسائل الأعضاء والعملاء المحتملين على أرقام النادي، والرد عليها من هنا.",
          "What members and leads write to the club's numbers, answered from here.",
        )}
        icon="whatsappInbox"
        title={p("صندوق رسائل واتساب", "WhatsApp inbox")}
      />
      {!branchId ? (
        <EmptyState
          description={p(
            "تظهر محادثات كل فرع وحدها.",
            "Each branch has its own conversations.",
          )}
          icon={<AppIcon name="branches" variant="tile" />}
          title={p("اختر فرعاً أولاً", "Choose a branch first")}
        />
      ) : list.error ? (
        <InlineAlert
          action={
            <Button
              onClick={() => void list.reload()}
              size="sm"
              variant="secondary"
            >
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={list.error}
        />
      ) : !data ? (
        <LoadingState label={p("جارٍ تحميل المحادثات…", "Loading…")} />
      ) : (
        <>
          {!data.enabled && (
            <EmptyState
              action={
                managesSettings ? (
                  <Button onClick={toSettings}>
                    {p("تشغيل الصندوق", "Turn the inbox on")}
                  </Button>
                ) : undefined
              }
              description={p(
                "لا تُحفظ الرسائل الجديدة حتى يُشغّل الصندوق من إعدادات واتساب.",
                "New messages are not kept until the inbox is turned on in WhatsApp settings.",
              )}
              icon={<AppIcon name="whatsappInbox" variant="tile" />}
              title={p("الصندوق متوقف", "The inbox is off")}
            />
          )}
          {(data.enabled || data.items.length > 0 || openId !== null) && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
              <Panel
                className={`flex flex-col gap-4 ${openId ? "hidden lg:flex" : ""}`}
              >
                <SearchField
                  clearLabel={p("مسح البحث", "Clear the search")}
                  label={p(
                    "ابحث باسم أو هاتف أو رقم عضوية",
                    "Search by name, phone or member number",
                  )}
                  onChange={setTyped}
                  value={typed}
                />
                {!search && (
                  <Tabs
                    // Four views side by side in a narrow column, so each one takes less room around its words.
                    className="[&>button]:px-2.5!"
                    idBase="inbox"
                    items={tabs}
                    label={p("المحادثات", "Conversations")}
                    onChange={(next) => {
                      setView(next);
                      setPage(1);
                    }}
                    value={view}
                    variant="pill"
                  />
                )}
                <TabPanel idBase="inbox" value={view}>
                  {data.items.length === 0 ? (
                    <EmptyState
                      description={nothing.description}
                      icon={<AppIcon name="whatsappInbox" variant="tile" />}
                      title={nothing.title}
                    />
                  ) : (
                    <ul className="space-y-1">
                      {data.items.map((one) => (
                        <li key={one.id}>
                          <Row
                            isArabic={isArabic}
                            one={one}
                            onOpen={() => setOpenId(one.id)}
                            open={one.id === openId}
                            showsNumber={isShown(layout, "columns", "number")}
                            showsBranch={isShown(layout, "columns", "branch")}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </TabPanel>
                {(page > 1 || data.hasMore) && (
                  <div className="flex justify-between gap-2">
                    <Button
                      disabled={page === 1}
                      onClick={() => setPage(page - 1)}
                      size="sm"
                      variant="secondary"
                    >
                      {p("السابق", "Previous")}
                    </Button>
                    <Button
                      disabled={!data.hasMore}
                      onClick={() => setPage(page + 1)}
                      size="sm"
                      variant="secondary"
                    >
                      {p("التالي", "Next")}
                    </Button>
                  </div>
                )}
              </Panel>
              {openId ? (
                <InboxThread
                  id={openId}
                  isArabic={isArabic}
                  key={openId}
                  layout={layout}
                  onBack={() => setOpenId(null)}
                  onChanged={() => void list.reload()}
                />
              ) : (
                <Panel className="hidden lg:block">
                  <EmptyState
                    description={p(
                      "اختر محادثة من القائمة لقراءتها والرد عليها.",
                      "Choose one from the list to read and answer it.",
                    )}
                    icon={<AppIcon name="whatsappInbox" variant="tile" />}
                    title={p("لم تُفتح محادثة", "No conversation open")}
                  />
                </Panel>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Row({
  one,
  open,
  isArabic,
  showsNumber,
  showsBranch,
  onOpen,
}: {
  one: InboxConversation;
  open: boolean;
  isArabic: boolean;
  showsNumber: boolean;
  showsBranch: boolean;
  onOpen: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const about = [
    one.assignedTo?.name,
    showsNumber ? one.account.label : null,
    showsBranch && one.branchId === null
      ? p("فرعه غير معروف", "Branch not known")
      : null,
  ].filter((words): words is string => Boolean(words));
  return (
    <button
      aria-current={open ? "true" : undefined}
      className={`flex w-full items-start gap-3 rounded-2xl p-3 text-start ${open ? "bg-slate-100" : "hover:bg-slate-50"}`}
      onClick={onOpen}
      type="button"
    >
      <Monogram id={one.phone} name={one.name ?? "#"} size="md" />
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span
            className={`truncate ${one.waitingSince ? "font-black" : "font-semibold"}`}
          >
            <bdi>{contactName(one)}</bdi>
          </span>
          <span className="shrink-0 text-xs text-slate-500 tabular-nums">
            {whenText(one.lastMessage.at, isArabic, new Date())}
          </span>
        </span>
        <span className="truncate text-sm text-slate-500" dir="auto">
          {lastLine(one.lastMessage, isArabic)}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          {one.late && (
            <StatusBadge status="OVERDUE" tone="danger">
              {p("تأخر الرد", "Answer is late")}
            </StatusBadge>
          )}
          {about.length > 0 && <span>{about.join(" · ")}</span>}
        </span>
      </span>
    </button>
  );
}
