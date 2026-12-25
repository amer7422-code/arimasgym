import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatDate } from "../../shared/formatters";
import { useAutoRefresh } from "../../shared/liveSync/useAutoRefresh";
import AppIcon from "../../shared/ui/AppIcon";
import { Button, SelectField, StatusBadge } from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { FilterBar } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import {
  TRANSFER_WORDS,
  inventoryError,
  type TransferPage,
  type TransferRow,
  type TransferStatus,
} from "./inventoryShared";
import { SendTransferModal, TransferModal } from "./TransferModals";

// INV-01: goods this branch sent to another one, and goods on their way to it.

type Props = {
  isArabic: boolean;
  branchId: string;
  canSend: boolean;
  onChanged: () => void;
};
const PAGE_SIZE = 25;

export default function TransfersTab({
  isArabic,
  branchId,
  canSend,
  onChanged,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [data, setData] = useState<TransferPage | null>(null);
  const [status, setStatus] = useState<TransferStatus | "">("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      const mine = quiet ? version.current : ++version.current;
      if (!quiet) setLoading(true);
      try {
        const answer = await apiRequest<TransferPage>(
          `/stock-transfers${query({ branchId, status, page: String(page), pageSize: String(PAGE_SIZE) })}`,
        );
        if (mine !== version.current) return;
        setData(answer);
        setError(null);
      } catch (reason) {
        if (quiet) throw reason;
        if (mine === version.current)
          setError(
            inventoryError(
              reason,
              isArabic,
              p("تعذر تحميل النقل.", "Could not load the transfers."),
            ),
          );
      } finally {
        if (!quiet && mine === version.current) setLoading(false);
      }
    },
    [branchId, status, page, isArabic],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useAutoRefresh(() => load(true), {
    enabled: !loading && !sending && openId === null,
  });

  const columns: DataTableColumn<TransferRow>[] = [
    {
      key: "transfer",
      header: p("النقل", "Transfer"),
      cell: (row) => {
        const incoming = row.toBranch.id === branchId;
        return (
          <div className="min-w-0">
            <p className="font-bold text-slate-900">
              {incoming
                ? p(`من ${row.fromBranch.name}`, `From ${row.fromBranch.name}`)
                : p(`إلى ${row.toBranch.name}`, `To ${row.toBranch.name}`)}
            </p>
            <p className="text-xs text-slate-500">
              <span className="tabular-nums" dir="ltr">
                {row.transferNo}
              </span>
              {p(` · ${row.lineCount} منتج`, ` · ${row.lineCount} products`)}
            </p>
          </div>
        );
      },
    },
    {
      key: "sent",
      header: p("أُرسل", "Sent"),
      cell: (row) => (
        <span className="text-sm">
          <span className="block whitespace-nowrap tabular-nums">
            {formatDate(row.sentAt, locale)}
          </span>
          <span className="text-xs text-slate-500">
            {row.sentBy.name ?? p("غير معروف", "Unknown")}
          </span>
        </span>
      ),
    },
    {
      key: "status",
      header: p("الحالة", "Status"),
      cell: (row) => (
        <StatusBadge tone={TRANSFER_WORDS[row.status].tone}>
          {isArabic
            ? TRANSFER_WORDS[row.status].ar
            : TRANSFER_WORDS[row.status].en}
        </StatusBadge>
      ),
    },
    {
      key: "open",
      header: "",
      label: p("التفاصيل", "Details"),
      align: "end",
      cell: (row) => {
        const receive = row.status === "SENT" && row.toBranch.id === branchId;
        return (
          <Button
            onClick={() => setOpenId(row.id)}
            size="sm"
            variant={receive ? "primary" : "secondary"}
          >
            {receive ? p("استلام", "Receive") : p("التفاصيل", "Details")}
          </Button>
        );
      },
    },
  ];
  const sendButton = canSend && (
    <Button onClick={() => setSending(true)}>
      {p("نقل بضاعة", "Send goods")}
    </Button>
  );
  const done = (text: string) => {
    setSending(false);
    setOpenId(null);
    notify(text, { tone: "success" });
    void load();
    onChanged();
  };

  return (
    <div className="space-y-4">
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
      <FilterBar label={p("تصفية النقل", "Filter transfers")}>
        <SelectField
          label={p("الحالة", "Status")}
          onChange={(event) => {
            setStatus(event.target.value as TransferStatus | "");
            setPage(1);
          }}
          value={status}
        >
          <option value="">{p("كل الحالات", "Every status")}</option>
          {(Object.keys(TRANSFER_WORDS) as TransferStatus[]).map((key) => (
            <option key={key} value={key}>
              {isArabic ? TRANSFER_WORDS[key].ar : TRANSFER_WORDS[key].en}
            </option>
          ))}
        </SelectField>
        {sendButton}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              action={!status && sendButton ? sendButton : undefined}
              description={p(
                "انقل بضاعة إلى فرع آخر، ويستلمها موظف هناك.",
                "Send goods to another branch, and someone there receives them.",
              )}
              icon={<AppIcon name="inventory" variant="tile" />}
              title={p("لا نقل", "No transfers")}
            />
          }
          isArabic={isArabic}
          label={p("النقل بين الفروع", "Transfers between branches")}
          loading={loading}
          pagination={{
            page,
            pages: Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE)),
            total: data?.total ?? 0,
            onPage: setPage,
          }}
          rowKey={(row) => row.id}
          rows={data?.items ?? []}
        />
      </div>
      {sending && (
        <SendTransferModal
          branchId={branchId}
          isArabic={isArabic}
          onClose={() => setSending(false)}
          onDone={() =>
            done(
              p(
                "أُرسلت البضاعة، وتنتظر استلام الفرع الآخر.",
                "Goods sent. The other branch has to receive them.",
              ),
            )
          }
        />
      )}
      {openId && (
        <TransferModal
          branchId={branchId}
          id={openId}
          isArabic={isArabic}
          onClose={() => setOpenId(null)}
          onDone={done}
        />
      )}
    </div>
  );
}
