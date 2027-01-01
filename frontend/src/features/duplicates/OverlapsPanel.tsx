import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatDate, formatNumber } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { query } from "../hr/hrShared";
import { fileHash } from "./MemberFile";
import {
  duplicateError,
  localeOf,
  type OverlapRow,
  type OverlapSubscription,
  type OverlapsAnswer,
} from "./duplicatesShared";

// SMALL-01: members with two subscriptions on the same days. It changes nothing: the button opens the member's file, where
// one of them is cancelled, changed or moved by whoever may.
export default function OverlapsPanel({
  branchId,
  manyBranches,
  isArabic,
}: {
  /** Undefined reads every branch the person may see. */
  branchId: string | undefined;
  manyBranches: boolean;
  isArabic: boolean;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = localeOf(isArabic);
  const [data, setData] = useState<OverlapsAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    const mine = ++version.current;
    setLoading(true);
    setError(null);
    try {
      const answer = await apiRequest<OverlapsAnswer>(
        `/members/subscription-overlaps${query({ branchId })}`,
      );
      if (mine === version.current) setData(answer);
    } catch (reason) {
      if (mine === version.current)
        setError(
          duplicateError(
            reason,
            isArabic,
            isArabic ? "تعذر تحميل القائمة." : "Could not load the list.",
          ),
        );
    } finally {
      if (mine === version.current) setLoading(false);
    }
  }, [branchId, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const subscription = (one: OverlapSubscription) => (
    <span className="block">
      <span className="block font-bold">{one.planName}</span>
      <span className="block text-xs text-slate-500">
        {formatDate(one.startDate, locale)} – {formatDate(one.endDate, locale)}
        {one.frozen && ` · ${p("مجمّد", "Frozen")}`}
      </span>
    </span>
  );

  const columns: DataTableColumn<OverlapRow>[] = [
    {
      key: "member",
      header: p("العضو", "Member"),
      cell: (row) => (
        <span className="block">
          <span className="block font-bold">{row.fullName}</span>
          <span className="block text-xs text-slate-500">
            #{formatNumber(row.memberNo, locale)}
            {manyBranches && ` · ${row.homeBranchName}`}
          </span>
        </span>
      ),
      sortValue: (row) => row.fullName,
    },
    {
      key: "first",
      header: p("الاشتراك الأول", "First subscription"),
      cell: (row) => subscription(row.first),
    },
    {
      key: "second",
      header: p("الاشتراك الثاني", "Second subscription"),
      cell: (row) => subscription(row.second),
    },
    {
      key: "days",
      header: p("أيام مشتركة", "Days both run"),
      cell: (row) => (
        <span className="tabular-nums">{formatNumber(row.days, locale)}</span>
      ),
      sortValue: (row) => row.days,
    },
    {
      key: "allowed",
      header: p("المراجعة", "Review"),
      cell: (row) =>
        data?.overlapByType && !row.sameType ? (
          <StatusBadge>
            {p("نوعان مختلفان، مسموح", "Two types, allowed")}
          </StatusBadge>
        ) : (
          <StatusBadge status="OVERDUE" tone="warning">
            {p("يحتاج مراجعة", "Needs a look")}
          </StatusBadge>
        ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <Button
          onClick={() => {
            window.location.hash = fileHash(row.memberId);
          }}
          size="sm"
          variant="secondary"
        >
          {p("فتح الملف", "Open the file")}
        </Button>
      ),
    },
  ];

  if (error)
    return (
      <InlineAlert
        action={
          <Button onClick={() => void load()} size="sm" variant="secondary">
            {p("إعادة المحاولة", "Try again")}
          </Button>
        }
        message={error}
      />
    );
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {data?.overlapByType
          ? p(
              "سياسة الباقات تسمح بنوعين مختلفين معاً، فراجع أولاً الاشتراكات من النوع نفسه.",
              "The package policy lets different types run together, so look at the same type first.",
            )
          : p(
              "أعضاء لهم اشتراكان يعملان في الأيام نفسها، من اليوم فصاعداً.",
              "Members with two subscriptions on the same days, from today on.",
            )}
      </p>
      {data?.cut && (
        <p className="text-sm text-amber-700" role="status">
          {p(
            `تظهر أول ${formatNumber(data.rows.length, locale)} من ${formatNumber(data.total, locale)}.`,
            `The first ${formatNumber(data.rows.length, locale)} of ${formatNumber(data.total, locale)} show.`,
          )}
        </p>
      )}
      <DataTable
        columns={columns}
        empty={
          <EmptyState
            description={p(
              "لكل عضو اشتراك واحد في اليوم.",
              "Every member has one subscription a day.",
            )}
            icon={<AppIcon name="duplicates" variant="tile" />}
            title={p("لا اشتراكات مكررة", "No overlapping subscriptions")}
          />
        }
        isArabic={isArabic}
        label={p("الاشتراكات المكررة", "Overlapping subscriptions")}
        loading={loading}
        rowKey={(row) => `${row.first.id}:${row.second.id}`}
        rows={data?.rows ?? []}
      />
    </div>
  );
}
