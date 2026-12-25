import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  CheckboxField,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { Download } from "../../shared/ui/solidGlyphs";
import { notify } from "../../shared/ui/Toast";
import { downloadText } from "../hr/attendanceCsv";
import { query } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import FilePick from "./FilePick";
import {
  DOCUMENT_STATES,
  dayText,
  documentsCsv,
  downloadFile,
  peopleError,
  say,
  typeName,
  type DocumentType,
  type DocumentsOverview,
  type DocumentsRow,
  type FileToSend,
  type StaffDocument,
} from "./peopleShared";

// HR-PEOPLE-09: the papers of everybody who works at the branch: what is missing, what ends soon and what ended.
type Show = "" | "attention";
type Props = {
  branchId: string;
  isArabic: boolean;
  canManage: boolean;
  layout: ScreenLayout;
};

export default function DocumentsTab({
  branchId,
  isArabic,
  canManage,
  layout,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [data, setData] = useState<DocumentsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState("");
  const [show, setShow] = useState<Show>("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingTypes, setEditingTypes] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(
        await apiRequest<DocumentsOverview>(
          `/hr/documents${query({ branchId })}`,
        ),
      );
      setError(null);
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر تحميل المستندات.", "Could not load the documents."),
        ),
      );
    }
  }, [branchId, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const waiting = (row: DocumentsRow) =>
    row.attention.missing.length +
    row.attention.expiring.length +
    row.attention.expired.length;
  const wanted = words.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter(
    (row) =>
      (!wanted || row.employee.fullName.toLowerCase().includes(wanted)) &&
      (show === "" || waiting(row) > 0),
  );
  const nameOf = (id: string) => {
    const type = data?.types.find((t) => t.id === id);
    return type ? typeName(type, isArabic) : "";
  };
  const shown = data?.rows.find((r) => r.employee.employeeProfileId === openId);

  const columns: DataTableColumn<DocumentsRow>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <Monogram name={row.employee.fullName} size="sm" />
          <div className="min-w-0">
            <p className="font-bold text-slate-900">{row.employee.fullName}</p>
            <p className="text-xs text-slate-500">{row.employee.title}</p>
          </div>
        </div>
      ),
      sortValue: (row) => row.employee.fullName,
    },
    {
      key: "count",
      header: p("المستندات", "Documents"),
      cell: (row) => (
        <span className="tabular-nums">{row.documents.length}</span>
      ),
      sortValue: (row) => row.documents.length,
    },
    {
      key: "attention",
      header: p("يحتاج انتباهاً", "Needs attention"),
      cell: (row) =>
        waiting(row) === 0 ? (
          <StatusBadge tone="success">{p("مكتمل", "Complete")}</StatusBadge>
        ) : (
          <span className="flex flex-wrap gap-1.5">
            {row.attention.expired.map((id) => (
              <StatusBadge key={`e-${id}`} tone="danger">
                {p(`انتهى: ${nameOf(id)}`, `Ended: ${nameOf(id)}`)}
              </StatusBadge>
            ))}
            {row.attention.expiring.map((id) => (
              <StatusBadge key={`s-${id}`} tone="warning">
                {p(`ينتهي قريباً: ${nameOf(id)}`, `Ends soon: ${nameOf(id)}`)}
              </StatusBadge>
            ))}
            {row.attention.missing.map((id) => (
              <StatusBadge key={`m-${id}`} tone="neutral">
                {p(`ناقص: ${nameOf(id)}`, `Missing: ${nameOf(id)}`)}
              </StatusBadge>
            ))}
          </span>
        ),
      sortValue: waiting,
    },
    {
      key: "open",
      header: "",
      label: p("المستندات", "Documents"),
      align: "end",
      cell: (row) => (
        <Button
          onClick={() => setOpenId(row.employee.employeeProfileId)}
          size="sm"
          variant="secondary"
        >
          {p("فتح", "Open")}
        </Button>
      ),
    },
  ];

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
      <FilterBar label={p("تصفية المستندات", "Filter documents")}>
        <SearchField
          clearLabel={p("مسح البحث", "Clear search")}
          label={p("ابحث باسم الموظف", "Search by employee")}
          onChange={setWords}
          value={words}
        />
        <SelectField
          label={p("المعروض", "Show")}
          onChange={(event) => setShow(event.target.value as Show)}
          value={show}
        >
          <option value="">{p("كل الموظفين", "Everybody")}</option>
          <option value="attention">
            {p("ما يحتاج انتباهاً", "What needs attention")}
          </option>
        </SelectField>
        {canManage && (
          <Button onClick={() => setEditingTypes(true)} variant="secondary">
            {p("أنواع المستندات", "Document types")}
          </Button>
        )}
        {isShown(layout, "buttons", "export") && data && (
          <Button
            disabled={rows.length === 0}
            onClick={() =>
              downloadText(
                "staff-documents.csv",
                documentsCsv({ ...data, rows }, isArabic),
              )
            }
            variant="secondary"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {p("تنزيل", "Download")}
          </Button>
        )}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              description={
                wanted || show
                  ? p("غيّر البحث أو المعروض.", "Change the search or filter.")
                  : p(
                      "يظهر هنا من له ملف موظف في هذا الفرع.",
                      "People with an employee file at this branch show here.",
                    )
              }
              icon={<AppIcon name="people" variant="tile" />}
              title={p("لا موظفين", "Nobody here")}
            />
          }
          isArabic={isArabic}
          label={p("مستندات الموظفين", "Staff documents")}
          loading={data === null && !error}
          rowKey={(row) => row.employee.employeeProfileId}
          rows={rows}
        />
      </div>
      {shown && data && (
        <Modal
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setOpenId(null)}
          title={p(
            `مستندات ${shown.employee.fullName}`,
            `${shown.employee.fullName}'s documents`,
          )}
          wide
        >
          <EmployeeDocuments
            canAdd={canManage && isShown(layout, "buttons", "addDocument")}
            canManage={canManage}
            documents={shown.documents}
            employeeProfileId={shown.employee.employeeProfileId}
            isArabic={isArabic}
            layout={layout}
            onChanged={() => void load()}
            types={data.types}
          />
        </Modal>
      )}
      {editingTypes && data && (
        <TypesModal
          isArabic={isArabic}
          onChanged={() => void load()}
          onClose={() => setEditingTypes(false)}
          types={data.types}
        />
      )}
    </div>
  );
}

/** One employee's papers. The employee file shows the same list. */
export function EmployeeDocuments({
  documents,
  types,
  employeeProfileId,
  canAdd,
  canManage,
  isArabic,
  layout,
  onChanged,
}: {
  documents: StaffDocument[];
  types: DocumentType[];
  employeeProfileId: string;
  canAdd: boolean;
  canManage: boolean;
  isArabic: boolean;
  layout: ScreenLayout;
  onChanged: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function act(id: string, run: () => Promise<unknown>, done?: string) {
    setBusyId(id);
    try {
      await run();
      if (done) {
        notify(done, { tone: "success" });
        onChanged();
      }
    } catch (reason) {
      notify(
        peopleError(
          reason,
          isArabic,
          p("تعذر تنفيذ الخطوة.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: StaffDocument) {
    const reason = await askText({
      title: p("إزالة المستند؟", "Remove the document?"),
      message: p(
        "يُحذف الملف نفسه نهائياً، ويبقى سطر الإزالة وسببها في السجل.",
        "The file itself is deleted for good. The removal and its reason stay in the log.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 300,
      tone: "danger",
      confirmLabel: p("إزالة المستند", "Remove the document"),
    });
    if (!reason?.trim()) return;
    await act(
      row.id,
      () =>
        apiRequest(`/hr/documents/${encodeURIComponent(row.id)}/remove`, {
          method: "POST",
          body: { reason: reason.trim() },
        }),
      p("أُزيل المستند.", "Document removed."),
    );
  }

  return (
    <div className="space-y-4 text-sm">
      {documents.length === 0 && !adding && (
        <EmptyState icon={<AppIcon name="people" variant="tile" />}>
          {p("لا مستندات لهذا الموظف بعد.", "No documents yet.")}
        </EmptyState>
      )}
      <ul className="divide-y divide-slate-100">
        {documents.map((row) => (
          <li
            className="flex flex-wrap items-center justify-between gap-3 py-3"
            key={row.id}
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-bold">
                {typeName(row.type, isArabic)}
                <StatusBadge tone={DOCUMENT_STATES[row.state].tone}>
                  {say(DOCUMENT_STATES[row.state], isArabic)}
                </StatusBadge>
              </p>
              <p className="text-xs text-slate-500">
                {row.issuedOn &&
                  `${p("صدر", "Issued")} ${dayText(row.issuedOn, isArabic)} · `}
                {row.expiresOn
                  ? `${p("ينتهي", "Ends")} ${dayText(row.expiresOn, isArabic)}`
                  : p("بلا تاريخ انتهاء", "No end date")}
              </p>
              {row.note && <p className="text-xs">{row.note}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {row.file && (
                <Button
                  loading={busyId === row.id}
                  onClick={() =>
                    void act(row.id, () =>
                      downloadFile(
                        `/hr/documents/${encodeURIComponent(row.id)}/file`,
                      ),
                    )
                  }
                  size="sm"
                  variant="secondary"
                >
                  {p("تنزيل الملف", "Download the file")}
                </Button>
              )}
              {canManage && (
                <Button
                  onClick={() => void remove(row)}
                  size="sm"
                  variant="tertiary"
                >
                  {p("إزالة", "Remove")}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {canAdd && !adding && (
        <Button onClick={() => setAdding(true)}>
          {p("مستند جديد", "New document")}
        </Button>
      )}
      {adding && (
        <DocumentForm
          employeeProfileId={employeeProfileId}
          isArabic={isArabic}
          layout={layout}
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            notify(p("أُضيف المستند.", "Document added."), { tone: "success" });
            onChanged();
          }}
          types={types.filter((t) => t.isActive)}
        />
      )}
    </div>
  );
}

function DocumentForm({
  employeeProfileId,
  types,
  isArabic,
  layout,
  onCancel,
  onSaved,
}: {
  employeeProfileId: string;
  types: DocumentType[];
  isArabic: boolean;
  layout: ScreenLayout;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    typeId: types[0]?.id ?? "",
    issuedOn: "",
    expiresOn: "",
    note: "",
  });
  const [file, setFile] = useState<FileToSend | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const type = types.find((t) => t.id === draft.typeId);
  const endMissing = Boolean(type?.hasExpiry && !draft.expiresOn);
  const fileMissing = fieldRequired(layout, "documentFile") && !file;

  async function save() {
    setChecked(true);
    if (!type || endMissing || fileMissing || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      employeeProfileId,
      typeId: type.id,
      issuedOn: draft.issuedOn || null,
      expiresOn: draft.expiresOn || null,
      note: draft.note.trim() || null,
      ...(file ? { file } : {}),
    };
    try {
      await send("/hr/documents", body, keyFor("document", body));
      onSaved();
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذرت إضافة المستند.", "Could not add the document."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="space-y-4 border-t border-slate-200 pt-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {error && <InlineAlert message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={p("نوع المستند", "Document type")}
          name="typeId"
          onChange={(event) =>
            setDraft((d) => ({ ...d, typeId: event.target.value }))
          }
          required
          value={draft.typeId}
        >
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {typeName(t, isArabic)}
            </option>
          ))}
        </SelectField>
        <TextField
          label={p("ملاحظة", "Note")}
          maxLength={500}
          name="note"
          onChange={(event) =>
            setDraft((d) => ({ ...d, note: event.target.value }))
          }
          value={draft.note}
        />
        <TextField
          label={p("تاريخ الإصدار", "Issued on")}
          name="issuedOn"
          onChange={(event) =>
            setDraft((d) => ({ ...d, issuedOn: event.target.value }))
          }
          type="date"
          value={draft.issuedOn}
        />
        <TextField
          error={
            checked && endMissing
              ? p("اكتب تاريخ الانتهاء.", "Write the end date.")
              : undefined
          }
          label={p("تاريخ الانتهاء", "Ends on")}
          name="expiresOn"
          onChange={(event) =>
            setDraft((d) => ({ ...d, expiresOn: event.target.value }))
          }
          required={type?.hasExpiry}
          type="date"
          value={draft.expiresOn}
        />
      </div>
      {fieldShown(layout, "documentFile") && (
        <FilePick
          isArabic={isArabic}
          label={p("ملف المستند", "The document's file")}
          missing={
            checked && fileMissing
              ? p("أضف ملف المستند.", "Add the file.")
              : undefined
          }
          onChange={setFile}
          required={fieldRequired(layout, "documentFile")}
          value={file}
        />
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} variant="secondary">
          {p("إلغاء", "Cancel")}
        </Button>
        <Button loading={saving} type="submit">
          {p("حفظ المستند", "Save the document")}
        </Button>
      </div>
    </form>
  );
}

function TypesModal({
  types,
  isArabic,
  onClose,
  onChanged,
}: {
  types: DocumentType[];
  isArabic: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    nameAr: "",
    nameEn: "",
    isRequired: false,
    hasExpiry: true,
  });
  const ready =
    draft.nameAr.trim().length >= 2 && draft.nameEn.trim().length >= 2;

  async function act(id: string, run: () => Promise<unknown>) {
    if (busy) return;
    setBusy(id);
    setError(null);
    try {
      await run();
      onChanged();
    } catch (reason) {
      setError(
        peopleError(reason, isArabic, p("تعذر الحفظ.", "Could not save.")),
      );
    } finally {
      setBusy(null);
    }
  }
  const change = (type: DocumentType, body: Partial<DocumentType>) =>
    act(type.id, () =>
      apiRequest(`/hr/document-types/${encodeURIComponent(type.id)}`, {
        method: "PATCH",
        body,
      }),
    );

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("أنواع المستندات", "Document types")}
      wide
    >
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          {p(
            "القائمة واحدة لكل الفروع. المطلوب يظهر ناقصاً عند كل موظف حتى يُضاف.",
            "One list for every branch. A required one shows as missing for each employee until it is added.",
          )}
        </p>
        {error && <InlineAlert message={error} />}
        <ul className="divide-y divide-slate-100">
          {types.map((type) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-3"
              key={type.id}
            >
              <span className="flex flex-wrap items-center gap-2 font-bold">
                {typeName(type, isArabic)}
                {!type.isActive && (
                  <StatusBadge>{p("موقوف", "Switched off")}</StatusBadge>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-4">
                <CheckboxField
                  checked={type.isRequired}
                  disabled={busy !== null}
                  label={p("مطلوب", "Required")}
                  onChange={(event) =>
                    void change(type, { isRequired: event.target.checked })
                  }
                />
                <CheckboxField
                  checked={type.hasExpiry}
                  disabled={busy !== null}
                  label={p("له تاريخ انتهاء", "Has an end date")}
                  onChange={(event) =>
                    void change(type, { hasExpiry: event.target.checked })
                  }
                />
                <Button
                  loading={busy === type.id}
                  onClick={() =>
                    void change(type, { isActive: !type.isActive })
                  }
                  size="sm"
                  variant="tertiary"
                >
                  {type.isActive
                    ? p("إيقاف", "Switch off")
                    : p("تفعيل", "Switch on")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <form
          className="space-y-3 border-t border-slate-200 pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            void act("new", async () => {
              await apiRequest("/hr/document-types", {
                method: "POST",
                body: {
                  ...draft,
                  nameAr: draft.nameAr.trim(),
                  nameEn: draft.nameEn.trim(),
                },
              });
              setDraft((d) => ({ ...d, nameAr: "", nameEn: "" }));
            });
          }}
        >
          <h3 className="font-extrabold">{p("نوع جديد", "New type")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={p("الاسم بالعربية", "Arabic name")}
              maxLength={80}
              name="nameAr"
              onChange={(event) =>
                setDraft((d) => ({ ...d, nameAr: event.target.value }))
              }
              required
              value={draft.nameAr}
            />
            <TextField
              dir="ltr"
              label={p("الاسم بالإنجليزية", "English name")}
              maxLength={80}
              name="nameEn"
              onChange={(event) =>
                setDraft((d) => ({ ...d, nameEn: event.target.value }))
              }
              required
              value={draft.nameEn}
            />
            <CheckboxField
              checked={draft.isRequired}
              label={p("مطلوب من كل موظف", "Required from every employee")}
              onChange={(event) =>
                setDraft((d) => ({ ...d, isRequired: event.target.checked }))
              }
            />
            <CheckboxField
              checked={draft.hasExpiry}
              label={p("له تاريخ انتهاء", "Has an end date")}
              onChange={(event) =>
                setDraft((d) => ({ ...d, hasExpiry: event.target.checked }))
              }
            />
          </div>
          <Button disabled={!ready} loading={busy === "new"} type="submit">
            {p("إضافة النوع", "Add the type")}
          </Button>
        </form>
      </div>
    </Modal>
  );
}
