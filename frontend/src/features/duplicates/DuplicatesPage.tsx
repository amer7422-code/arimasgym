import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { formatNumber } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import {
  EmptyState,
  InlineAlert,
  LoadingState,
  PageHeader,
} from "../../shared/ui/Primitives";
import { SearchField } from "../../shared/ui/SearchField";
import { TabPanel, Tabs } from "../../shared/ui/Tabs";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import MemberFile, { fileHash } from "./MemberFile";
import MergeWindow from "./MergeWindow";
import OverlapsPanel from "./OverlapsPanel";
import PickPairWindow from "./PickPairWindow";
import {
  REASONS,
  duplicateError,
  filterPairs,
  localeOf,
  say,
  type DuplicatePair,
  type DuplicatesAnswer,
} from "./duplicatesShared";

// SMALL-01: Club → Review of duplicates. Members who look entered twice (member.merge, the owner's at first) and members
// with two subscriptions on the same days (member.read). Merging needs a reason and is kept in the activity log.
type Props = { isArabic: boolean };
type Tab = "members" | "subscriptions";
type Pair = { keepId: string; duplicateId: string };
/** Pairs shown before "show more". */
const PAGE = 20;

export default function DuplicatesPage({ isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const locale = localeOf(isArabic);
  const canMerge = auth.hasPermission("member.merge");
  const canRead = auth.hasPermission("member.read");
  const [tab, setTab] = useState<Tab>(canMerge ? "members" : "subscriptions");
  const manyBranches = auth.branches.length > 1;
  // One person is often entered at two branches, so every branch is read first.
  const [everyBranch, setEveryBranch] = useState(true);
  const branchId =
    everyBranch && manyBranches ? undefined : (auth.branchId ?? undefined);

  const [data, setData] = useState<DuplicatesAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [picking, setPicking] = useState(false);
  const [merging, setMerging] = useState<Pair | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    if (!canMerge) return;
    const mine = ++version.current;
    setLoading(true);
    setError(null);
    try {
      const answer = await apiRequest<DuplicatesAnswer>(
        `/members/duplicates${query({ branchId })}`,
      );
      if (mine === version.current) setData(answer);
    } catch (reason) {
      if (mine === version.current)
        setError(
          duplicateError(
            reason,
            isArabic,
            isArabic
              ? "تعذر تحميل الملفات المكررة."
              : "Could not load the duplicate files.",
          ),
        );
    } finally {
      if (mine === version.current) setLoading(false);
    }
  }, [branchId, canMerge, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  async function dismiss(pair: DuplicatePair) {
    setDismissing(pair.first.id + pair.second.id);
    try {
      await apiRequest("/members/duplicates/dismiss", {
        method: "POST",
        body: { firstId: pair.first.id, secondId: pair.second.id },
      });
      notify(
        p(
          "لن يظهر هذان الملفان معاً مرة أخرى.",
          "These two files will not show together again.",
        ),
        { tone: "success" },
      );
      await load();
    } catch (reason) {
      notify(
        duplicateError(
          reason,
          isArabic,
          p("تعذر حفظ ذلك.", "Could not save that."),
        ),
        { tone: "error" },
      );
    } finally {
      setDismissing(null);
    }
  }

  const pairs = filterPairs(data?.pairs ?? [], search);
  const members = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <SearchField
          className="min-w-56 flex-1"
          clearLabel={p("مسح البحث", "Clear the search")}
          label={p(
            "ابحث بالاسم أو الرقم أو الهاتف",
            "Search the name, number or phone",
          )}
          onChange={(value) => {
            setSearch(value);
            setShown(PAGE);
          }}
          value={search}
        />
        {auth.branchId && (
          <Button onClick={() => setPicking(true)} variant="secondary">
            {p("دمج ملفين أختارهما", "Merge two files I choose")}
          </Button>
        )}
      </div>
      {error ? (
        <InlineAlert
          action={
            <Button onClick={() => void load()} size="sm" variant="secondary">
              {p("إعادة المحاولة", "Try again")}
            </Button>
          }
          message={error}
        />
      ) : loading && !data ? (
        <LoadingState label={p("جارٍ البحث عن المكرر…", "Looking…")} />
      ) : pairs.length === 0 ? (
        <EmptyState
          action={
            search.trim() && (
              <Button onClick={() => setSearch("")} variant="secondary">
                {p("عرض الكل", "Show all")}
              </Button>
            )
          }
          description={
            search.trim()
              ? undefined
              : p(
                  "لا ملفان يشتركان في الهاتف أو الوثيقة أو البريد أو الاسم.",
                  "No two files share a phone, a document, an email or a name.",
                )
          }
          icon={<AppIcon name="duplicates" variant="tile" />}
          title={
            search.trim()
              ? p("لا ملف يطابق البحث", "No file matches")
              : p("لا ملفات مكررة", "No duplicate files")
          }
        />
      ) : (
        <>
          <p className="text-sm text-slate-600" role="status">
            {data?.cut
              ? p(
                  `وجدنا ${formatNumber(data.total, locale)}، وتظهر أول ${formatNumber(data.pairs.length, locale)}.`,
                  `Found ${formatNumber(data.total, locale)}; the first ${formatNumber(data.pairs.length, locale)} show.`,
                )
              : p(
                  `الحالات التي قد تكون لشخص واحد: ${formatNumber(pairs.length, locale)}`,
                  `Pairs that may be one person: ${formatNumber(pairs.length, locale)}`,
                )}
          </p>
          <ul className="space-y-4">
            {pairs.slice(0, shown).map((pair) => {
              const key = pair.first.id + pair.second.id;
              return (
                <li
                  className="space-y-3 rounded-ui-card border border-border-default bg-surface p-4"
                  key={key}
                >
                  <div className="flex flex-wrap gap-2">
                    {pair.reasons.map((reason) => (
                      <StatusBadge
                        key={reason}
                        tone={reason === "NAME" ? "neutral" : "warning"}
                      >
                        {say(REASONS[reason], isArabic)}
                      </StatusBadge>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <MemberFile isArabic={isArabic} member={pair.first} />
                    <MemberFile isArabic={isArabic} member={pair.second} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {pair.actions.merge && (
                      <Button
                        onClick={() =>
                          setMerging({
                            keepId: pair.first.id,
                            duplicateId: pair.second.id,
                          })
                        }
                        size="sm"
                      >
                        {p("مراجعة الدمج", "Review the merge")}
                      </Button>
                    )}
                    {pair.actions.dismiss && (
                      <Button
                        loading={dismissing === key}
                        onClick={() => void dismiss(pair)}
                        size="sm"
                        variant="secondary"
                      >
                        {p("شخصان مختلفان", "Two different people")}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {pairs.length > shown && (
            <Button
              onClick={() => setShown((count) => count + PAGE)}
              variant="secondary"
            >
              {p("عرض المزيد", "Show more")}
            </Button>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        description={p(
          "ملفات قد تكون لشخص واحد، وأعضاء لهم اشتراكان في الأيام نفسها.",
          "Files that may be one person, and members with two subscriptions on the same days.",
        )}
        eyebrow={p("إدارة النادي", "Club management")}
        icon="duplicates"
        title={p("مراجعة المكرر", "Review of duplicates")}
      />
      {manyBranches && auth.branchId && (
        <div className="max-w-xs">
          <SelectField
            label={p("الفروع", "Branches")}
            onChange={(event) => {
              setEveryBranch(event.target.value === "all");
              setShown(PAGE);
            }}
            value={everyBranch ? "all" : "one"}
          >
            <option value="all">{p("كل الفروع معاً", "Every branch")}</option>
            <option value="one">
              {auth.branches.find((branch) => branch.id === auth.branchId)
                ?.name ?? p("هذا الفرع", "This branch")}
            </option>
          </SelectField>
        </div>
      )}
      <Tabs
        idBase="duplicates"
        items={[
          {
            id: "members",
            label: p("أعضاء مكررون", "Duplicate members"),
            count: data?.total,
            hidden: !canMerge,
          },
          {
            id: "subscriptions",
            label: p("اشتراكات مكررة", "Overlapping subscriptions"),
            hidden: !canRead,
          },
        ]}
        label={p("نوع المراجعة", "What to review")}
        onChange={setTab}
        value={tab}
      />
      <TabPanel idBase="duplicates" value={tab}>
        {tab === "members" ? (
          members
        ) : (
          <OverlapsPanel
            branchId={branchId}
            isArabic={isArabic}
            manyBranches={manyBranches}
          />
        )}
      </TabPanel>
      {picking && auth.branchId && (
        <PickPairWindow
          branchId={auth.branchId}
          isArabic={isArabic}
          onClose={() => setPicking(false)}
          onPicked={(pair) => {
            setPicking(false);
            setMerging(pair);
          }}
        />
      )}
      {merging && (
        <MergeWindow
          isArabic={isArabic}
          onClose={() => setMerging(null)}
          onMerged={(answer) => {
            setMerging(null);
            notify(
              p(
                `دُمج الملف #${answer.closedMemberNo}.`,
                `File #${answer.closedMemberNo} was merged.`,
              ),
              { tone: "success" },
            );
            window.location.hash = fileHash(answer.keptId);
          }}
          pair={merging}
        />
      )}
    </div>
  );
}
