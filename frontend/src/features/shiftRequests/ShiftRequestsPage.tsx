import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
} from "../../shared/ui/Primitives";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import MyShiftsPanel from "./MyShiftsPanel";
import PermitForm from "./PermitForm";
import PermitForStaff from "./PermitForStaff";
import {
  PermitCard,
  SwapCard,
  type PermitAction,
  type SwapAction,
} from "./RequestCards";
import SwapForm from "./SwapForm";
import {
  permitKindsShown,
  requestError,
  type BranchShiftRequests,
  type MyShift,
  type MyShiftRequests,
  type Permit,
  type Swap,
} from "./shiftRequestsShared";

// SHIFT-SWAP-01: Shifts and attendance → Shift requests. Staff swap a shift with a colleague or ask for a permit to arrive
// late, leave early or go out; the colleague answers a swap first, then a manager decides. Linked to the rest: an approved
// swap changes the weekly planner, an approved permit changes how the attendance records count lateness, the bell and the
// approvals center bring the manager here, and "My attendance" has a card that opens it. Settings → Staff and permissions
// → Customise shift requests switches off any kind of request.
type Tab = "mine" | "waiting" | "history";
type Props = { isArabic: boolean; onOpenSettings?: () => void };
type OpenForm =
  | { kind: "swap"; shift: MyShift }
  | { kind: "permit"; shift: MyShift }
  | { kind: "staff" };

export default function ShiftRequestsPage({ isArabic, onOpenSettings }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const branchId = auth.branchId;
  const layout = useScreenLayout("shiftRequests");
  const asks = auth.hasPermission("hr.requests.create");
  const approvesPermits = auth.hasPermission("hr.permits.approve");
  const approves = approvesPermits || auth.hasPermission("hr.swaps.approve");
  const historyShown = approves && isShown(layout, "columns", "history");

  const [mine, setMine] = useState<MyShiftRequests | null>(null);
  const [noFile, setNoFile] = useState(false);
  const [waiting, setWaiting] = useState<BranchShiftRequests | null>(null);
  const [history, setHistory] = useState<BranchShiftRequests | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [open, setOpen] = useState<OpenForm | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // The page opens where something waits for the reader: a colleague first, then the branch (see load).
  const toAnswer = mine?.asked.filter((swap) => swap.can.accept).length ?? 0;
  const toDecide = waiting
    ? waiting.swaps.filter((swap) => swap.can.approve).length +
      waiting.permits.filter((permit) => permit.can.approve).length
    : 0;
  const tab: Tab =
    chosen && (chosen !== "history" || historyShown)
      ? chosen
      : asks
        ? "mine"
        : "waiting";
  const readsHistory = tab === "history";

  // The latest load wins: an answer for the branch left behind is dropped.
  const turn = useRef(0);
  const load = useCallback(async () => {
    turn.current += 1;
    const now = turn.current;
    const branch = (view: "open" | "closed") =>
      apiRequest<BranchShiftRequests>(
        `/hr/shift-requests${query({ branchId: branchId ?? "", view })}`,
      );
    try {
      const [own, here, before] = await Promise.all([
        asks
          ? apiRequest<MyShiftRequests>("/hr/shift-requests/me").catch(
              (reason: unknown) => {
                // A manager may have no employee file and still decide.
                if (reason instanceof ApiError && reason.status === 404)
                  return "none" as const;
                throw reason;
              },
            )
          : null,
        approves && branchId ? branch("open") : null,
        readsHistory && branchId ? branch("closed") : null,
      ]);
      if (now !== turn.current) return;
      setNoFile(own === "none");
      setMine(own === "none" ? null : own);
      setWaiting(here);
      if (before) setHistory(before);
      setError(null);
      const asked =
        own !== null &&
        own !== "none" &&
        own.asked.some((swap) => swap.can.accept);
      const decides =
        here !== null &&
        [...here.swaps, ...here.permits].some((one) => one.can.approve);
      const opensAt: Tab =
        !asks || (approves && (own === "none" || (!asked && decides)))
          ? "waiting"
          : "mine";
      setChosen((current) => current ?? opensAt);
    } catch (reason) {
      if (now !== turn.current) return;
      setError(
        requestError(
          reason,
          isArabic,
          isArabic ? "تعذر تحميل الطلبات." : "Could not load the requests.",
        ),
      );
    }
  }, [asks, approves, branchId, readsHistory, isArabic]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    setHistory(null);
  }, [branchId]);
  useAutoRefresh(load, { enabled: open === null && busyId === null });

  async function run(id: string, path: string, body: object, done: string) {
    setBusyId(id);
    try {
      await apiRequest(path, { method: "POST", body });
      notify(done, { tone: "success" });
    } catch (reason) {
      notify(
        requestError(
          reason,
          isArabic,
          p("تعذر تنفيذ الخطوة.", "Could not do this."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
      await load();
    }
  }

  /** The words of a refusal; null when the person steps back or wrote too little. */
  async function why(title: string): Promise<string | null> {
    const text = await askText({
      title,
      label: p("سبب الرفض", "Why it is refused"),
      required: true,
      maxLength: 300,
      tone: "danger",
      confirmLabel: p("رفض الطلب", "Refuse it"),
    });
    if (text === null) return null;
    if (text.trim().length >= 3) return text.trim();
    notify(
      p(
        "اكتب السبب في ثلاثة أحرف على الأقل.",
        "Write the reason, three letters at least.",
      ),
      { tone: "error" },
    );
    return null;
  }

  async function onSwapAct(swap: Swap, action: SwapAction) {
    const path = `/hr/shift-swaps/${encodeURIComponent(swap.id)}`;
    const asker = swap.requester.fullName;
    if (action === "accept") {
      const yes = await askConfirm({
        title: p(`الموافقة على طلب ${asker}؟`, `Agree to ${asker}'s request?`),
        message: p(
          "يصل بعدها إلى المدير، ويتغير الجدول عند موافقته.",
          "It then goes to a manager, and the plan changes when they approve.",
        ),
        confirmLabel: p("أوافق", "I agree"),
      });
      if (yes)
        await run(
          swap.id,
          `${path}/answer`,
          { accept: true },
          p("وصل الطلب إلى المدير.", "The request went to a manager."),
        );
    } else if (action === "decline") {
      const text = await askText({
        title: p(`الاعتذار عن طلب ${asker}؟`, `Decline ${asker}'s request?`),
        label: p("رسالة لزميلك (اختيارية)", "A note to them (optional)"),
        maxLength: 300,
        confirmLabel: p("أعتذر", "I decline"),
      });
      if (text !== null)
        await run(
          swap.id,
          `${path}/answer`,
          { accept: false, note: text.trim() || null },
          p("أُبلغ زميلك باعتذارك.", "Your colleague was told."),
        );
    } else if (action === "approve") {
      const yes = await askConfirm({
        title: p(
          `الموافقة على تبديل ${asker} مع ${swap.colleague.fullName}؟`,
          `Approve the swap of ${asker} and ${swap.colleague.fullName}?`,
        ),
        message: p(
          "يتغير جدول الورديات فوراً.",
          "The shift plan changes at once.",
        ),
        confirmLabel: p("موافقة", "Approve"),
      });
      if (yes)
        await run(
          swap.id,
          `${path}/approve`,
          {},
          p("تمت الموافقة وتغيّر الجدول.", "Approved, and the plan changed."),
        );
    } else if (action === "reject") {
      const note = await why(
        p(`رفض طلب ${asker}؟`, `Refuse ${asker}'s request?`),
      );
      if (note !== null)
        await run(
          swap.id,
          `${path}/reject`,
          { note },
          p("رُفض الطلب.", "Request refused."),
        );
    } else {
      const yes = await askConfirm({
        title: p("سحب طلب التبديل؟", "Withdraw the swap request?"),
        tone: "danger",
        confirmLabel: p("سحب الطلب", "Withdraw"),
      });
      if (yes)
        await run(
          swap.id,
          `${path}/cancel`,
          {},
          p("سُحب الطلب.", "Request withdrawn."),
        );
    }
  }

  async function onPermitAct(permit: Permit, action: PermitAction) {
    const path = `/hr/time-permits/${encodeURIComponent(permit.id)}`;
    const name = permit.employee.fullName;
    if (action === "approve") {
      await run(
        permit.id,
        `${path}/approve`,
        {},
        p(`اعتُمد إذن ${name}.`, `${name}'s permit approved.`),
      );
    } else if (action === "reject") {
      const note = await why(p(`رفض إذن ${name}؟`, `Refuse ${name}'s permit?`));
      if (note !== null)
        await run(
          permit.id,
          `${path}/reject`,
          { note },
          p("رُفض الإذن.", "Permit refused."),
        );
    } else {
      const own = permit.status === "PENDING";
      const yes = await askConfirm({
        title: own
          ? p("سحب طلب الإذن؟", "Withdraw the permit request?")
          : p(`إلغاء إذن ${name}؟`, `Cancel ${name}'s permit?`),
        ...(own
          ? {}
          : {
              message: p(
                "يُحسب التأخير والخروج المبكر في ذلك اليوم من جديد بلا الإذن.",
                "Lateness and early leave of that day are counted again without it.",
              ),
            }),
        tone: "danger",
        confirmLabel: own
          ? p("سحب الطلب", "Withdraw")
          : p("إلغاء الإذن", "Cancel the permit"),
      });
      if (yes)
        await run(
          permit.id,
          `${path}/cancel`,
          {},
          own
            ? p("سُحب الطلب.", "Request withdrawn.")
            : p("أُلغي الإذن.", "Permit cancelled."),
        );
    }
  }

  function saved(message: string) {
    setOpen(null);
    notify(message, { tone: "success" });
    void load();
  }

  const branchOf = (shift: MyShift) =>
    mine?.branches.find((one) => one.id === shift.branchId);
  const writesForStaff =
    approvesPermits &&
    Boolean(branchId) &&
    auth.hasPermission("hr.shifts.read") &&
    isShown(layout, "buttons", "permitForOthers");

  const cards = (swaps: Swap[], permits: Permit[]) =>
    swaps.length + permits.length > 0 && (
      <ul className="grid gap-3 lg:grid-cols-2">
        {swaps.map((swap) => (
          <SwapCard
            busy={busyId === swap.id}
            isArabic={isArabic}
            key={swap.id}
            onAct={(one, action) => void onSwapAct(one, action)}
            swap={swap}
            userId={auth.user?.id ?? null}
          />
        ))}
        {permits.map((permit) => (
          <PermitCard
            busy={busyId === permit.id}
            isArabic={isArabic}
            key={permit.id}
            onAct={(one, action) => void onPermitAct(one, action)}
            permit={permit}
          />
        ))}
      </ul>
    );
  // What the reader decides comes first; what still waits for somebody else is apart, under its own words.
  const list = (data: BranchShiftRequests, empty: [string, string]) => {
    if (data.swaps.length + data.permits.length === 0)
      return (
        <EmptyState
          description={empty[1]}
          icon={<AppIcon name="shiftRequests" variant="tile" />}
          title={empty[0]}
        />
      );
    const later = data.swaps.filter(
      (swap) => swap.status === "WAITING_COLLEAGUE" && !swap.problem,
    );
    return (
      <div className="space-y-6">
        {cards(
          data.swaps.filter((swap) => !later.includes(swap)),
          [...data.permits].sort(
            (a, b) => Number(b.can.approve) - Number(a.can.approve),
          ),
        )}
        {later.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-extrabold">
              {p("تنتظر رد الزميل أولاً", "Waiting for the colleague first")}
            </h2>
            {cards(later, [])}
          </section>
        )}
      </div>
    );
  };
  const loading = !error && (
    <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
  );
  const needsBranch = (
    <EmptyState
      description={p(
        "لكل فرع طلبات فريقه.",
        "Each branch has the requests of its own team.",
      )}
      icon={<AppIcon name="branches" variant="tile" />}
      title={p("اختر فرعاً أولاً", "Choose a branch first")}
    />
  );

  const body =
    tab === "mine" ? (
      noFile ? (
        <EmptyState
          description={p(
            "تظهر وردياتك هنا بعد أن يكمل المدير ملفك.",
            "Your shifts show here once a manager completes your file.",
          )}
          icon={<AppIcon name="staffUsers" variant="tile" />}
          title={p(
            "حسابك غير مرتبط بملف موظف",
            "Your account has no employee file",
          )}
        />
      ) : mine ? (
        <MyShiftsPanel
          busyId={busyId}
          isArabic={isArabic}
          layout={layout}
          mine={mine}
          now={Date.now()}
          userId={auth.user?.id ?? null}
          onPermit={(shift) => setOpen({ kind: "permit", shift })}
          onPermitAct={(one, action) => void onPermitAct(one, action)}
          onSwap={(shift) => setOpen({ kind: "swap", shift })}
          onSwapAct={(one, action) => void onSwapAct(one, action)}
        />
      ) : (
        loading
      )
    ) : !branchId ? (
      needsBranch
    ) : tab === "waiting" ? (
      waiting ? (
        list(waiting, [
          p("لا طلبات تنتظر", "Nothing waits"),
          p(
            "يظهر هنا كل طلب تبديل أو إذن فور إرساله.",
            "Each swap or permit shows here as soon as it is sent.",
          ),
        ])
      ) : (
        loading
      )
    ) : history ? (
      list(history, [
        p("لا طلبات سابقة", "No earlier requests"),
        p(
          "يحفظ السجل طلبات آخر 90 يوماً.",
          "The history keeps the last 90 days.",
        ),
      ])
    ) : (
      loading
    );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        actions={
          (onOpenSettings || writesForStaff) && (
            <>
              {onOpenSettings && (
                <Button onClick={onOpenSettings} variant="secondary">
                  {p("تخصيص الصفحة", "Customise the page")}
                </Button>
              )}
              {writesForStaff && (
                <Button onClick={() => setOpen({ kind: "staff" })}>
                  {p("إذن لموظف", "Permit for a staff member")}
                </Button>
              )}
            </>
          )
        }
        description={p(
          "تبديل وردية مع زميل، أو إذن تأخير أو خروج، ومتابعة الموافقة عليه.",
          "Swap a shift with a colleague or ask for a permit, and follow its approval.",
        )}
        eyebrow={p("الورديات والحضور", "Shifts & attendance")}
        icon="shiftRequests"
        title={p("طلبات الورديات", "Shift requests")}
      />

      {/* One part alone needs no switch. */}
      {approves && (
        <Tabs
          idBase="shift-requests"
          items={[
            {
              id: "mine",
              label: p("ورديتي وطلباتي", "My shifts and requests"),
              count: toAnswer || undefined,
              hidden: !asks,
            },
            {
              id: "waiting",
              label: p("تنتظر القرار", "Waiting"),
              count: toDecide || undefined,
              hidden: !approves,
            },
            {
              id: "history",
              label: p("السجل", "History"),
              hidden: !historyShown,
            },
          ]}
          label={p("أقسام الطلبات", "Parts of the requests")}
          onChange={setChosen}
          value={tab}
          variant="pill"
        />
      )}

      {error && (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      )}

      {approves ? (
        <TabPanel idBase="shift-requests" value={tab}>
          {body}
        </TabPanel>
      ) : (
        body
      )}

      {open?.kind === "swap" && (
        <SwapForm
          isArabic={isArabic}
          layout={layout}
          onClose={() => setOpen(null)}
          onSaved={(swap) =>
            saved(
              p(
                `أُرسل الطلب إلى ${swap.colleague.fullName}.`,
                `Sent to ${swap.colleague.fullName}.`,
              ),
            )
          }
          shift={open.shift}
          timeZone={branchOf(open.shift)?.timeZone ?? "UTC"}
        />
      )}
      {open?.kind === "permit" && (
        <PermitForm
          isArabic={isArabic}
          kinds={permitKindsShown(layout)}
          layout={layout}
          limits={branchOf(open.shift)}
          onClose={() => setOpen(null)}
          onSaved={() =>
            saved(
              p(
                "أُرسل طلب الإذن إلى المدير.",
                "The permit request went to a manager.",
              ),
            )
          }
          shift={open.shift}
          timeZone={branchOf(open.shift)?.timeZone ?? "UTC"}
        />
      )}
      {open?.kind === "staff" && branchId && (
        <PermitForStaff
          branchId={branchId}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setOpen(null)}
          onSaved={(permit) =>
            saved(
              p(
                `حُفظ إذن ${permit.employee.fullName}.`,
                `${permit.employee.fullName}'s permit saved.`,
              ),
            )
          }
          userId={auth.user?.id ?? null}
        />
      )}
    </div>
  );
}
