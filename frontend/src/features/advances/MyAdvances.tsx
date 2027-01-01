import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import {
  isShown,
  useScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askConfirm } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { InlineAlert, LoadingState, Panel } from "../../shared/ui/Primitives";
import { LevelBar } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { cents, localeOf, money, monthText } from "../targets/targetsShared";
import AdvanceFormModal from "./AdvanceFormModal";
import {
  ADVANCES_HASH,
  STATUS_WORDS,
  advanceError,
  payslipText,
  problemText,
  type Advance,
  type MyAdvancesData,
} from "./advancesShared";

// ADV-01: the reader's own advances: what this month still allows, asking for one, and where each one stands. It stands on
// the advances page, and in "حضوري" in a short form that stays away until advances are switched on.

type Props = { isArabic: boolean; compact?: boolean; onChanged?: () => void };
const SHORT = 2;

export default function MyAdvances({
  isArabic,
  compact = false,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const { hasPermission } = useAuth();
  const allowed = hasPermission("advance.own");
  const readsAll = hasPermission("advance.read");
  const layout = useScreenLayout("advances");
  const [data, setData] = useState<MyAdvancesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      setData(await apiRequest<MyAdvancesData>("/advances/me"));
      setError(null);
    } catch (reason) {
      setError(
        advanceError(
          reason,
          isArabic,
          isArabic ? "تعذر تحميل سلفتك." : "Could not load your advances.",
        ),
      );
    }
  }, [allowed, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(load, {
    enabled: allowed && !asking && busyId === null,
  });

  async function withdraw(advance: Advance) {
    const yes = await askConfirm({
      title: p(
        `سحب طلب ${money(advance.amount, advance.currency, true)}؟`,
        `Withdraw the request for ${money(advance.amount, advance.currency, false)}?`,
      ),
      confirmLabel: p("سحب الطلب", "Withdraw"),
      tone: "danger",
    });
    if (!yes) return;
    setBusyId(advance.id);
    try {
      await apiRequest(`/advances/${encodeURIComponent(advance.id)}/withdraw`, {
        method: "POST",
      });
      notify(p("سُحب الطلب.", "Request withdrawn."), { tone: "success" });
    } catch (reason) {
      notify(
        advanceError(
          reason,
          isArabic,
          p("تعذر سحب الطلب.", "Could not withdraw the request."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
      await load();
      onChanged?.();
    }
  }

  if (!allowed) return null;
  // Whoever manages the advances without being paid a salary here has none of their own.
  if (data && !data.branch && data.items.length === 0 && readsAll) return null;
  // Nothing to say on a page that is about something else.
  if (compact && (!data || (!data.enabled && data.items.length === 0)))
    return null;

  const items = compact ? data?.items.slice(0, SHORT) : data?.items;
  const mayAsk =
    data !== null &&
    data.branch !== null &&
    data.problem === null &&
    data.staffMayAsk &&
    isShown(layout, "buttons", "ask");
  const showRoom =
    data !== null &&
    data.branch !== null &&
    data.enabled &&
    data.staffMayAsk &&
    data.problem !== "NO_SALARY";

  return (
    <Panel>
      <section aria-labelledby="my-advances" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black" id="my-advances">
            {p("سلفتي", "My advances")}
          </h2>
          <div className="flex flex-wrap gap-2">
            {compact && (
              <Button
                onClick={() => {
                  window.location.hash = ADVANCES_HASH;
                }}
                size="sm"
                variant="tertiary"
              >
                {p("كل السلف", "All of them")}
              </Button>
            )}
            {mayAsk && (
              <Button onClick={() => setAsking(true)} size="sm">
                {p("طلب سلفة", "Ask for an advance")}
              </Button>
            )}
          </div>
        </div>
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
        {!data && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} rows={2} />
        )}
        {data && showRoom && data.branch && (
          <div className="space-y-2">
            <p className="text-sm text-slate-500">
              {p(
                `المتاح من راتب ${monthText(data.month, true)}`,
                `Left from the salary of ${monthText(data.month, false)}`,
              )}
            </p>
            <p className="text-2xl font-black tabular-nums">
              {money(data.available, data.branch.currency, isArabic)}
            </p>
            <LevelBar
              kind="left"
              max={cents(data.limit)}
              value={cents(data.available)}
            />
            <p className="text-sm text-slate-600">
              {p(
                `الحد ${money(data.limit, data.branch.currency, true)}، وهو ${data.maxPercent}% من الراتب. تُخصم السلفة كاملة من راتب الشهر نفسه.`,
                `The limit is ${money(data.limit, data.branch.currency, false)}, ${data.maxPercent}% of the salary. An advance is taken whole from the same month's salary.`,
              )}
            </p>
          </div>
        )}
        {data && data.problem && (
          <p className="text-sm text-slate-600">
            {problemText(data.problem, data, isArabic)}
          </p>
        )}
        {data && data.enabled && !data.staffMayAsk && (
          <p className="text-sm text-slate-600">
            {p(
              "تسجّل الإدارة السلف في هذا الفرع.",
              "The management records the advances at this branch.",
            )}
          </p>
        )}
        {items && items.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {items.map((advance) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={advance.id}
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-bold tabular-nums">
                    {money(advance.amount, advance.currency, isArabic)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(advance.requestedAt, localeOf(isArabic), {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                    {payslipText(advance, isArabic) &&
                      ` · ${payslipText(advance, isArabic)}`}
                  </p>
                  {advance.expired && (
                    <p className="text-xs text-slate-500">
                      {p(
                        "انتهى شهرها قبل الصرف. اطلب سلفة جديدة.",
                        "Its month ended before it was paid. Ask for a new one.",
                      )}
                    </p>
                  )}
                  {advance.decisionNote && (
                    <p className="text-xs text-rose-700">
                      {advance.decisionNote}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    status={STATUS_WORDS[advance.status].symbol}
                    tone={STATUS_WORDS[advance.status].tone}
                  >
                    {STATUS_WORDS[advance.status][isArabic ? "ar" : "en"]}
                  </StatusBadge>
                  {advance.actions.withdraw && (
                    <Button
                      loading={busyId === advance.id}
                      onClick={() => void withdraw(advance)}
                      size="sm"
                      variant="tertiary"
                    >
                      {p("سحب الطلب", "Withdraw")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {asking && data?.branch && (
        <AdvanceFormModal
          isArabic={isArabic}
          month={data.month}
          onClose={() => setAsking(false)}
          onSaved={() => {
            setAsking(false);
            notify(p("أُرسل طلب السلفة.", "The request was sent."), {
              tone: "success",
            });
            void load();
            onChanged?.();
          }}
          rules={{ ...data, currency: data.branch.currency }}
          target={{ own: true, available: data.available }}
        />
      )}
    </Panel>
  );
}
