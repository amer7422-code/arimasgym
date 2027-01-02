import { useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import AppIcon from "../../shared/ui/AppIcon";
import { askConfirm, askText } from "../../shared/ui/ConfirmDialog";
import { Button, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { Amount, Answer, Notice } from "../accounting/AccountingParts";
import { accountingError, personText } from "../accounting/accountingShared";
import { useAccounting } from "../accounting/useAccounting";
import { newIdempotencyKey, query } from "../hr/hrShared";
import { momentText } from "../people/peopleShared";
import { money, monthText } from "../targets/targetsShared";
import type {
  Depreciation,
  DepreciationLine,
  DepreciationRun,
} from "./assetsShared";

// FIN-PAGES-01: what the assets lost in a month that is over. A person reads the month and posts it; what is sent is the total they
// read, so a month that changed meanwhile is refused and read again. Months go in order, and the last one can be taken back.
type Props = {
  branchId: string;
  isArabic: boolean;
  onChanged: () => void;
  onOpenAsset: (id: string) => void;
};

export default function DepreciationTab({
  branchId,
  isArabic,
  onChanged,
  onOpenAsset,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const read = useAccounting<Depreciation>({
    group: `depreciation:${branchId}`,
    path: `/assets/depreciation${query({ branchId })}`,
    isArabic,
    fallback: p("تعذر تحميل الإهلاك.", "Could not load the depreciation."),
    paused: busy !== null,
  });

  async function send(
    name: string,
    route: string,
    body: unknown,
    done: string,
  ) {
    const key = keys.current.get(name) ?? newIdempotencyKey();
    keys.current.set(name, key);
    setBusy(name);
    setError(null);
    try {
      await apiRequest<unknown>(route, {
        method: "POST",
        body,
        headers: { "Idempotency-Key": key },
      });
      // Done once: a month that was taken back is posted again with a key of its own.
      keys.current.delete(name);
      notify(done, { tone: "success" });
      onChanged();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("لم تتم الخطوة.", "The step was not done."),
        ),
      );
    } finally {
      setBusy(null);
      await read.reload();
    }
  }

  async function post(data: Depreciation) {
    if (!data.next || busy) return;
    const { month, total, monthClosed } = data.next;
    const name = monthText(month, isArabic);
    const sum = money(total, data.currency, isArabic);
    const sure = await askConfirm({
      title: p(`تسجيل إهلاك ${name}؟`, `Post the depreciation of ${name}?`),
      message: [
        p(
          `يُسجَّل ${sum} مصروف إهلاك، وتنقص قيمة الأصول به. لا يخرج نقد.`,
          `${sum} is recorded as depreciation and the assets are worth that much less. No cash moves.`,
        ),
        monthClosed
          ? p(
              "الشهر مغلق، فيُحسب القيد بتاريخ اليوم.",
              "The month is closed, so the entry is dated today.",
            )
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: p("تسجيل الإهلاك", "Post it"),
    });
    if (!sure) return;
    await send(
      `post:${month}:${total}`,
      "/assets/depreciation",
      { branchId, month, total },
      p(`سُجّل إهلاك ${name}.`, `Depreciation of ${name} posted.`),
    );
  }

  async function reverse(run: DepreciationRun) {
    const name = monthText(run.month, isArabic);
    const text = await askText({
      title: p(
        `إلغاء إهلاك ${name}؟`,
        `Take back the depreciation of ${name}?`,
      ),
      message: p(
        "يُسجَّل قيد عكسي، ويعود الشهر إلى الانتظار.",
        "An opposite entry is posted and the month waits again.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
      confirmLabel: p("إلغاء الإهلاك", "Take it back"),
    });
    if (text === null || busy) return;
    const reason = text.trim();
    if (reason.length < 3) {
      setError(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
      );
      return;
    }
    await send(
      `reverse:${run.id}:${reason}`,
      `/assets/depreciation/${encodeURIComponent(run.id)}/reverse`,
      { reason },
      p(`أُلغي إهلاك ${name}.`, `Depreciation of ${name} taken back.`),
    );
  }

  const lineColumns = (
    currency: string,
  ): DataTableColumn<DepreciationLine>[] => [
    {
      key: "asset",
      header: p("الأصل", "Asset"),
      cell: (line) => (
        <button
          className="min-h-11 text-start font-bold text-violet-700 hover:underline"
          onClick={() => onOpenAsset(line.assetId)}
          type="button"
        >
          <span className="block">{line.name}</span>
          <span className="block text-xs font-normal tabular-nums text-slate-500">
            <bdi dir="ltr">{line.assetNo}</bdi>
          </span>
        </button>
      ),
      sortValue: (line) => line.name,
    },
    {
      key: "amount",
      header: p("إهلاك الشهر", "This month"),
      cell: (line) => (
        <Amount
          className="font-bold"
          currency={currency}
          isArabic={isArabic}
          value={line.amount}
        />
      ),
      sortValue: (line) => Number(line.amount),
    },
    {
      key: "value",
      header: p("القيمة بعده", "Value after it"),
      cell: (line) => (
        <Amount
          currency={currency}
          isArabic={isArabic}
          value={line.bookValue}
        />
      ),
      sortValue: (line) => Number(line.bookValue),
    },
  ];
  const runColumns: DataTableColumn<DepreciationRun>[] = [
    {
      key: "month",
      header: p("الشهر", "Month"),
      cell: (run) => (
        <span className="font-bold">{monthText(run.month, isArabic)}</span>
      ),
    },
    {
      key: "total",
      header: p("المجموع", "Total"),
      cell: (run) => (
        <div>
          <Amount
            className="font-bold"
            currency={run.currency}
            isArabic={isArabic}
            value={run.total}
          />
          <p className="text-xs text-slate-500">
            {p(`الأصول: ${run.assets}`, `Assets: ${run.assets}`)}
          </p>
        </div>
      ),
    },
    {
      key: "by",
      header: p("سجّله", "Posted by"),
      cell: (run) => (
        <div>
          <p>{personText(run.postedBy, isArabic)}</p>
          <p className="text-xs tabular-nums text-slate-500">
            {momentText(run.postedAt, isArabic)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (run) =>
        run.status === "POSTED" ? (
          <StatusBadge status="POSTED" tone="success">
            {p("مسجّل", "Posted")}
          </StatusBadge>
        ) : (
          <div className="space-y-1">
            <StatusBadge status="REVERSED">
              {p("أُلغي بقيد عكسي", "Taken back")}
            </StatusBadge>
            {run.reversalReason && (
              <p className="text-xs text-rose-700">{run.reversalReason}</p>
            )}
          </div>
        ),
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (run) =>
        run.actions.reverse && (
          <Button
            disabled={busy !== null}
            onClick={() => void reverse(run)}
            size="sm"
            variant="tertiary"
          >
            {p("إلغاء الإهلاك", "Take it back")}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {error && <InlineAlert message={error} />}
      <Answer isArabic={isArabic} read={read}>
        {(data) => (
          <>
            {data.withoutLife.length > 0 && (
              <Notice
                action={
                  <Button
                    onClick={() => {
                      const first = data.withoutLife[0];
                      if (first) onOpenAsset(first.id);
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    {p("فتح أولها", "Open the first")}
                  </Button>
                }
              >
                {p(
                  `أصول بلا مدة استخدام فلا تُهلك: ${data.withoutLife
                    .slice(0, 3)
                    .map((one) => one.name)
                    .join(
                      "، ",
                    )}${data.withoutLife.length > 3 ? " وغيرها" : ""}.`,
                  `No length of use, so no depreciation: ${data.withoutLife
                    .slice(0, 3)
                    .map((one) => one.name)
                    .join(
                      ", ",
                    )}${data.withoutLife.length > 3 ? " and more" : ""}.`,
                )}
              </Notice>
            )}
            {data.next ? (
              <section className="space-y-3">
                <Panel className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-extrabold text-slate-900">
                      {p(
                        `إهلاك ${monthText(data.next.month, isArabic)}`,
                        `Depreciation of ${monthText(data.next.month, isArabic)}`,
                      )}
                    </h2>
                    <p className="text-lg font-black">
                      <Amount
                        currency={data.currency}
                        isArabic={isArabic}
                        value={data.next.total}
                      />
                    </p>
                    {data.next.waiting > 1 && (
                      <p className="text-xs text-slate-500">
                        {p(
                          `الأشهر المنتظرة: ${data.next.waiting}، وتُسجَّل بالترتيب.`,
                          `Months waiting: ${data.next.waiting}, posted in order.`,
                        )}
                      </p>
                    )}
                  </div>
                  {data.can.post && (
                    <Button
                      loading={busy?.startsWith("post:") ?? false}
                      onClick={() => void post(data)}
                    >
                      {p("تسجيل الإهلاك", "Post it")}
                    </Button>
                  )}
                </Panel>
                <DataTable
                  columns={lineColumns(data.currency)}
                  isArabic={isArabic}
                  label={p("إهلاك كل أصل", "Each asset's share")}
                  rowKey={(line) => line.assetId}
                  rows={data.next.lines}
                />
              </section>
            ) : (
              <EmptyState
                description={p(
                  "يظهر الشهر هنا بعد أن ينتهي.",
                  "A month shows here once it is over.",
                )}
                icon={<AppIcon name="assets" variant="tile" />}
                title={p("لا شهر ينتظر التسجيل", "No month waits to be posted")}
              />
            )}
            {data.runs.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-extrabold text-slate-900">
                  {p("الأشهر السابقة", "Months before")}
                </h2>
                <DataTable
                  columns={runColumns}
                  isArabic={isArabic}
                  label={p("إهلاك الأشهر السابقة", "Depreciation posted")}
                  pageSize={12}
                  rowKey={(run) => run.id}
                  rows={data.runs}
                />
              </section>
            )}
          </>
        )}
      </Answer>
    </div>
  );
}
