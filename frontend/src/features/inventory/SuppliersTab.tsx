import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";
import AppIcon from "../../shared/ui/AppIcon";
import {
  Button,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { notify } from "../../shared/ui/Toast";
import {
  inventoryError,
  type Supplier,
  type SupplierRow,
} from "./inventoryShared";

// INV-01: who the club buys from. One list for every branch; the amounts cover the branches the reader sees.

type Props = {
  isArabic: boolean;
  canManage: boolean;
  onPurchases?: (supplier: Supplier) => void;
};

export default function SuppliersTab({
  isArabic,
  canManage,
  onPurchases,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const locale = isArabic ? "ar-EG" : "en-GB";
  const [rows, setRows] = useState<SupplierRow[] | null>(null);
  const [words, setWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await apiRequest<SupplierRow[]>("/suppliers"));
      setError(null);
    } catch (reason) {
      setError(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تحميل الموردين.", "Could not load the suppliers."),
        ),
      );
    }
  }, [isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(row: Supplier) {
    setBusyId(row.id);
    try {
      await apiRequest(`/suppliers/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        body: { isActive: !row.isActive },
      });
      await load();
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تغيير المورد.", "Could not change the supplier."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
    }
  }

  const amounts = (row: SupplierRow, key: "total" | "paid" | "owed") =>
    row.balances.length === 0 ? (
      <span className="text-slate-400">—</span>
    ) : (
      <span className="tabular-nums">
        {row.balances.map((balance) => (
          <span className="block" key={balance.currency}>
            {formatCurrency(balance[key], balance.currency, locale)}
          </span>
        ))}
      </span>
    );
  const wanted = words.trim().toLowerCase();
  const found = (rows ?? []).filter(
    (row) =>
      !wanted ||
      row.name.toLowerCase().includes(wanted) ||
      row.phone?.includes(wanted),
  );
  const columns: DataTableColumn<SupplierRow>[] = [
    {
      key: "name",
      header: p("المورد", "Supplier"),
      cell: (row) => (
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
            {row.name}
            {!row.isActive && (
              <StatusBadge>{p("موقوف", "Switched off")}</StatusBadge>
            )}
          </p>
          {row.phone && (
            <p className="text-xs text-slate-500">
              <span dir="ltr">{row.phone}</span>
            </p>
          )}
          {row.note && <p className="text-xs text-slate-500">{row.note}</p>}
        </div>
      ),
      sortValue: (row) => row.name,
    },
    {
      key: "total",
      header: p("المشتريات", "Purchases"),
      cell: (row) => amounts(row, "total"),
    },
    {
      key: "paid",
      header: p("المدفوع", "Paid"),
      cell: (row) => amounts(row, "paid"),
    },
    {
      key: "owed",
      header: p("الباقي له", "Left to pay"),
      cell: (row) => <span className="font-bold">{amounts(row, "owed")}</span>,
    },
    {
      key: "actions",
      header: "",
      label: p("الإجراءات", "Actions"),
      align: "end",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          {onPurchases && row.balances.length > 0 && (
            <Button
              onClick={() => onPurchases(row)}
              size="sm"
              variant="secondary"
            >
              {p("مشترياته", "Purchases")}
            </Button>
          )}
          {canManage && (
            <>
              <Button
                onClick={() => setEditing(row)}
                size="sm"
                variant="tertiary"
              >
                {p("تعديل", "Edit")}
              </Button>
              <Button
                loading={busyId === row.id}
                onClick={() => void toggle(row)}
                size="sm"
                variant="tertiary"
              >
                {row.isActive
                  ? p("إيقاف", "Switch off")
                  : p("تفعيل", "Switch on")}
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];
  const addButton = canManage && (
    <Button onClick={() => setEditing("new")}>
      {p("مورد جديد", "New supplier")}
    </Button>
  );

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
      <FilterBar label={p("تصفية الموردين", "Filter suppliers")}>
        <SearchField
          clearLabel={p("مسح البحث", "Clear search")}
          label={p("ابحث باسم المورد أو رقمه", "Search by name or phone")}
          onChange={setWords}
          value={words}
        />
        {addButton}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              action={!wanted && addButton ? addButton : undefined}
              description={
                wanted
                  ? p("غيّر كلمة البحث.", "Change the search.")
                  : p(
                      "أضف من تشتري منهم لتعرف ما بقي لكل مورد.",
                      "Add who you buy from to see what each is still owed.",
                    )
              }
              icon={<AppIcon name="inventory" variant="tile" />}
              title={p("لا موردين", "No suppliers")}
            />
          }
          isArabic={isArabic}
          label={p("الموردون", "Suppliers")}
          loading={rows === null && !error}
          rowKey={(row) => row.id}
          rows={found}
        />
      </div>
      {editing && (
        <SupplierModal
          isArabic={isArabic}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify(p("حُفظ المورد.", "Supplier saved."), { tone: "success" });
            void load();
          }}
          supplier={editing === "new" ? null : editing}
        />
      )}
    </div>
  );
}

function SupplierModal({
  isArabic,
  supplier,
  onClose,
  onSaved,
}: {
  isArabic: boolean;
  supplier: Supplier | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState({
    name: supplier?.name ?? "",
    phone: supplier?.phone ?? "",
    note: supplier?.note ?? "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOk = draft.name.trim().length >= 2;

  async function save() {
    setChecked(true);
    if (!nameOk || saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(
        supplier
          ? `/suppliers/${encodeURIComponent(supplier.id)}`
          : "/suppliers",
        {
          method: supplier ? "PATCH" : "POST",
          body: {
            name: draft.name.trim(),
            phone: draft.phone.trim(),
            note: draft.note.trim(),
          },
        },
      );
      onSaved();
    } catch (reason) {
      setError(
        inventoryError(
          reason,
          isArabic,
          p("تعذر حفظ المورد.", "Could not save the supplier."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        supplier
          ? p("تعديل المورد", "Edit the supplier")
          : p("مورد جديد", "New supplier")
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        <TextField
          error={
            checked && !nameOk
              ? p("اكتب اسم المورد.", "Write the supplier's name.")
              : undefined
          }
          label={p("اسم المورد", "Supplier's name")}
          maxLength={120}
          name="name"
          onChange={(event) =>
            setDraft((d) => ({ ...d, name: event.target.value }))
          }
          required
          value={draft.name}
        />
        <TextField
          dir="ltr"
          inputMode="tel"
          label={p("رقم الهاتف", "Phone")}
          maxLength={40}
          name="phone"
          onChange={(event) =>
            setDraft((d) => ({ ...d, phone: event.target.value }))
          }
          value={draft.phone}
        />
        <TextAreaField
          label={p("ملاحظة", "Note")}
          maxLength={500}
          name="note"
          onChange={(event) =>
            setDraft((d) => ({ ...d, note: event.target.value }))
          }
          value={draft.note}
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ", "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
