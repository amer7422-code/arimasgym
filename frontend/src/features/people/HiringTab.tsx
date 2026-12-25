import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  fieldRequired,
  fieldShown,
  isShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import Modal from "../../shared/ui/Modal";
import { EmptyState, InlineAlert, Panel } from "../../shared/ui/Primitives";
import { FilterBar, SearchField } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import { CLASSIFICATION_LABELS } from "../hr/staffScreensShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import ApplicantModal from "./ApplicantModal";
import FilePick from "./FilePick";
import {
  STAGES,
  STAGE_KEYS,
  dayText,
  peopleError,
  say,
  type Applicant,
  type ApplicantRow,
  type Classification,
  type FileToSend,
  type Opening,
  type Page,
  type Stage,
} from "./peopleShared";

// HR-PEOPLE-09: the branch's vacancies, and everybody who applied for them.
const PAGE_SIZE = 20;
type Props = { branchId: string; isArabic: boolean; layout: ScreenLayout };

export default function HiringTab({ branchId, isArabic, layout }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const canManage = auth.hasPermission("hr.hiring.manage");
  const [openings, setOpenings] = useState<Opening[] | null>(null);
  const [data, setData] = useState<Page<ApplicantRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const [words, setWords] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Opening | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const [shownId, setShownId] = useState<string | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    const mine = (version.current += 1);
    setLoading(true);
    try {
      const [vacancies, answer] = await Promise.all([
        apiRequest<Opening[]>(`/hr/openings${query({ branchId })}`),
        apiRequest<Page<ApplicantRow>>(
          `/hr/applicants${query({
            branchId,
            openingId,
            stage,
            q: applied.trim(),
            page: String(page),
            pageSize: String(PAGE_SIZE),
          })}`,
        ),
      ]);
      if (mine !== version.current) return;
      setOpenings(vacancies);
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === version.current)
        setError(
          peopleError(
            reason,
            isArabic,
            p("تعذر تحميل التوظيف.", "Could not load the hiring page."),
          ),
        );
    } finally {
      if (mine === version.current) setLoading(false);
    }
  }, [branchId, openingId, stage, applied, page, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const open = (openings ?? []).filter((o) => o.status === "OPEN");
  const canAddOpening = canManage && isShown(layout, "buttons", "addOpening");
  const canAddApplicant =
    canManage && open.length > 0 && isShown(layout, "buttons", "addApplicant");
  const addOpening = canAddOpening && (
    <Button onClick={() => setEditing("new")} variant="secondary">
      {p("وظيفة شاغرة جديدة", "New vacancy")}
    </Button>
  );

  const columns: DataTableColumn<ApplicantRow>[] = [
    {
      key: "name",
      header: p("المتقدم", "Applicant"),
      cell: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <Monogram name={row.fullName} size="sm" />
          <div className="min-w-0">
            <p className="font-bold text-slate-900">{row.fullName}</p>
            <p className="text-xs text-slate-500">
              <span dir="ltr">{row.phone}</span>
              {row.source && ` · ${row.source}`}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "opening",
      header: p("الوظيفة", "Vacancy"),
      cell: (row) => row.openingTitle,
    },
    {
      key: "date",
      header: p("تاريخ التقديم", "Applied on"),
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">
          {dayText(row.createdAt.slice(0, 10), isArabic)}
        </span>
      ),
    },
    {
      key: "stage",
      header: p("المرحلة", "Stage"),
      cell: (row) => (
        <StatusBadge tone={STAGES[row.stage].tone}>
          {say(STAGES[row.stage], isArabic)}
        </StatusBadge>
      ),
    },
    {
      key: "open",
      header: "",
      label: p("التفاصيل", "Details"),
      align: "end",
      cell: (row) => (
        <Button
          onClick={() => setShownId(row.id)}
          size="sm"
          variant="secondary"
        >
          {p("التفاصيل", "Details")}
        </Button>
      ),
    },
  ];
  const filtered = Boolean(applied || stage || openingId);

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

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold">
            {p("الوظائف الشاغرة", "Vacancies")}
          </h2>
          {addOpening}
        </div>
        {openings?.length === 0 && (
          <p className="text-sm text-slate-500">
            {p(
              "لا وظائف شاغرة. أضف وظيفة لتستقبل المتقدمين لها.",
              "No vacancies. Add one to take applicants for it.",
            )}
          </p>
        )}
        <ul className="divide-y divide-slate-100 text-sm">
          {(openings ?? []).map((o) => (
            <li
              className="flex flex-wrap items-center justify-between gap-3 py-2"
              key={o.id}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  {o.title}
                  {o.status === "CLOSED" && (
                    <StatusBadge>{p("مغلقة", "Closed")}</StatusBadge>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {p(
                    `عُيّن ${o.stages.HIRED} من ${o.positions}`,
                    `${o.stages.HIRED} of ${o.positions} hired`,
                  )}
                  {" · "}
                  {p(`جدد ${o.stages.NEW}`, `${o.stages.NEW} new`)}
                  {" · "}
                  {p(
                    `مقابلات ${o.stages.INTERVIEW}`,
                    `${o.stages.INTERVIEW} at interview`,
                  )}
                  {o.closesOn &&
                    ` · ${p("حتى", "until")} ${dayText(o.closesOn, isArabic)}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => {
                    setOpeningId(openingId === o.id ? "" : o.id);
                    setPage(1);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {openingId === o.id
                    ? p("كل المتقدمين", "All applicants")
                    : p("متقدموها", "Its applicants")}
                </Button>
                {canManage && (
                  <Button
                    onClick={() => setEditing(o)}
                    size="sm"
                    variant="tertiary"
                  >
                    {p("تعديل", "Edit")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(words);
          setPage(1);
        }}
      >
        <FilterBar label={p("تصفية المتقدمين", "Filter applicants")}>
          <SearchField
            clearLabel={p("مسح البحث", "Clear search")}
            label={p("ابحث بالاسم أو الهاتف", "Search by name or phone")}
            onChange={(value) => {
              setWords(value);
              if (!value) {
                setApplied("");
                setPage(1);
              }
            }}
            value={words}
          />
          <SelectField
            label={p("المرحلة", "Stage")}
            onChange={(event) => {
              setStage(event.target.value as Stage | "");
              setPage(1);
            }}
            value={stage}
          >
            <option value="">{p("كل المراحل", "Every stage")}</option>
            {STAGE_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(STAGES[key], isArabic)}
              </option>
            ))}
          </SelectField>
          <Button type="submit" variant="secondary">
            {p("بحث", "Search")}
          </Button>
          {canAddApplicant && (
            <Button onClick={() => setAdding(true)}>
              {p("متقدم جديد", "New applicant")}
            </Button>
          )}
        </FilterBar>
      </form>

      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              action={
                !filtered && canAddApplicant ? (
                  <Button onClick={() => setAdding(true)}>
                    {p("متقدم جديد", "New applicant")}
                  </Button>
                ) : undefined
              }
              description={
                filtered
                  ? p("غيّر البحث أو المرحلة.", "Change the search or stage.")
                  : p(
                      "يظهر هنا من يتقدم لوظائف الفرع.",
                      "People who apply for the branch's vacancies show here.",
                    )
              }
              icon={<AppIcon name="people" variant="tile" />}
              title={p("لا متقدمين", "No applicants")}
            />
          }
          isArabic={isArabic}
          label={p("المتقدمون", "Applicants")}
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

      {editing && (
        <OpeningModal
          branchId={branchId}
          isArabic={isArabic}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify(p("حُفظت الوظيفة.", "Vacancy saved."), { tone: "success" });
            void load();
          }}
          opening={editing === "new" ? null : editing}
        />
      )}
      {adding && (
        <NewApplicantModal
          isArabic={isArabic}
          layout={layout}
          onClose={() => setAdding(false)}
          onSaved={(applicant) => {
            setAdding(false);
            notify(p("أُضيف المتقدم.", "Applicant added."), {
              tone: "success",
            });
            setShownId(applicant.id);
            void load();
          }}
          openingId={openingId}
          openings={open}
        />
      )}
      {shownId && (
        <ApplicantModal
          canHire={isShown(layout, "buttons", "hire")}
          openings={openings ?? []}
          id={shownId}
          isArabic={isArabic}
          onChanged={() => void load()}
          onClose={() => setShownId(null)}
        />
      )}
    </div>
  );
}

function OpeningModal({
  branchId,
  isArabic,
  opening,
  onClose,
  onSaved,
}: {
  branchId: string;
  isArabic: boolean;
  opening: Opening | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    title: opening?.title ?? "",
    classification: (opening?.classification ?? "") as Classification | "",
    positions: String(opening?.positions ?? 1),
    description: opening?.description ?? "",
    closesOn: opening?.closesOn ?? "",
    status: opening?.status ?? "OPEN",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleOk = draft.title.trim().length >= 2;
  const positions = Number(draft.positions);
  const positionsOk =
    Number.isInteger(positions) && positions >= 1 && positions <= 99;

  async function save() {
    setChecked(true);
    if (!titleOk || !positionsOk || saving) return;
    setSaving(true);
    setError(null);
    const body = {
      title: draft.title.trim(),
      classification: draft.classification || null,
      positions,
      description: draft.description.trim() || null,
      closesOn: draft.closesOn || null,
    };
    try {
      if (opening)
        await apiRequest(`/hr/openings/${encodeURIComponent(opening.id)}`, {
          method: "PATCH",
          body: { ...body, status: draft.status },
        });
      else {
        const all = { branchId, ...body };
        await send("/hr/openings", all, keyFor("opening", all));
      }
      onSaved();
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر حفظ الوظيفة.", "Could not save the vacancy."),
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
        opening
          ? p("تعديل الوظيفة", "Edit the vacancy")
          : p("وظيفة شاغرة جديدة", "New vacancy")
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
            checked && !titleOk
              ? p("اكتب المسمى الوظيفي.", "Write the job title.")
              : undefined
          }
          label={p("المسمى الوظيفي", "Job title")}
          maxLength={120}
          name="title"
          onChange={(event) =>
            setDraft((d) => ({ ...d, title: event.target.value }))
          }
          required
          value={draft.title}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={p("التصنيف", "Classification")}
            name="classification"
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                classification: event.target.value as Classification | "",
              }))
            }
            value={draft.classification}
          >
            <option value="">{p("بلا تصنيف", "None")}</option>
            {Object.entries(CLASSIFICATION_LABELS).map(([key, words]) => (
              <option key={key} value={key}>
                {say(words, isArabic)}
              </option>
            ))}
          </SelectField>
          <TextField
            error={
              checked && !positionsOk
                ? p("اكتب عدداً من 1 إلى 99.", "Write a number from 1 to 99.")
                : undefined
            }
            inputMode="numeric"
            label={p("العدد المطلوب", "How many people")}
            name="positions"
            onChange={(event) =>
              setDraft((d) => ({ ...d, positions: event.target.value }))
            }
            required
            value={draft.positions}
          />
          <TextField
            label={p("آخر يوم للتقديم", "Last day to apply")}
            name="closesOn"
            onChange={(event) =>
              setDraft((d) => ({ ...d, closesOn: event.target.value }))
            }
            type="date"
            value={draft.closesOn}
          />
          {opening && (
            <SelectField
              label={p("الحالة", "Status")}
              name="status"
              onChange={(event) =>
                setDraft((d) => ({
                  ...d,
                  status: event.target.value as Opening["status"],
                }))
              }
              value={draft.status}
            >
              <option value="OPEN">{p("مفتوحة", "Open")}</option>
              <option value="CLOSED">{p("مغلقة", "Closed")}</option>
            </SelectField>
          )}
        </div>
        <TextAreaField
          label={p("الوصف والشروط", "Description and requirements")}
          maxLength={2000}
          name="description"
          onChange={(event) =>
            setDraft((d) => ({ ...d, description: event.target.value }))
          }
          value={draft.description}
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

function NewApplicantModal({
  isArabic,
  layout,
  openings,
  openingId,
  onClose,
  onSaved,
}: {
  isArabic: boolean;
  layout: ScreenLayout;
  openings: Opening[];
  openingId: string;
  onClose: () => void;
  onSaved: (applicant: Applicant) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    openingId: openings.some((o) => o.id === openingId)
      ? openingId
      : (openings[0]?.id ?? ""),
    fullName: "",
    phone: "",
    email: "",
    source: "",
    note: "",
  });
  const [cv, setCv] = useState<FileToSend | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOk = draft.fullName.trim().length >= 2;
  const phoneOk = /^\+?[0-9 ()-]{6,40}$/.test(draft.phone.trim());
  const needs = (key: string, value: unknown) =>
    fieldRequired(layout, key) && !value;
  const emailMissing = needs("applicantEmail", draft.email.trim());
  const sourceMissing = needs("applicantSource", draft.source.trim());
  const cvMissing = needs("applicantCv", cv);

  async function save() {
    setChecked(true);
    if (
      !nameOk ||
      !phoneOk ||
      emailMissing ||
      sourceMissing ||
      cvMissing ||
      saving
    )
      return;
    setSaving(true);
    setError(null);
    const body = {
      openingId: draft.openingId,
      fullName: draft.fullName.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim() || null,
      source: draft.source.trim() || null,
      note: draft.note.trim() || null,
      ...(cv ? { cv } : {}),
    };
    try {
      onSaved(
        await send<Applicant>(
          "/hr/applicants",
          body,
          keyFor("applicant", body),
        ),
      );
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذرت إضافة المتقدم.", "Could not add the applicant."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const text = (key: "fullName" | "phone" | "email" | "source" | "note") => ({
    name: key,
    onChange: (event: { target: { value: string } }) =>
      setDraft((d) => ({ ...d, [key]: event.target.value })),
    value: draft[key],
  });
  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("متقدم جديد", "New applicant")}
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
        <SelectField
          label={p("الوظيفة", "Vacancy")}
          name="openingId"
          onChange={(event) =>
            setDraft((d) => ({ ...d, openingId: event.target.value }))
          }
          required
          value={draft.openingId}
        >
          {openings.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            {...text("fullName")}
            error={
              checked && !nameOk
                ? p("اكتب اسم المتقدم.", "Write the applicant's name.")
                : undefined
            }
            label={p("الاسم", "Name")}
            maxLength={120}
            required
          />
          <TextField
            {...text("phone")}
            dir="ltr"
            error={
              checked && !phoneOk
                ? p("اكتب رقم هاتف صحيحاً.", "Write a valid phone number.")
                : undefined
            }
            inputMode="tel"
            label={p("الهاتف", "Phone")}
            maxLength={40}
            required
          />
          {fieldShown(layout, "applicantEmail") && (
            <TextField
              {...text("email")}
              dir="ltr"
              error={
                checked && emailMissing
                  ? p("اكتب بريد المتقدم.", "Write the applicant's e-mail.")
                  : undefined
              }
              label={p("البريد الإلكتروني", "E-mail")}
              maxLength={160}
              required={fieldRequired(layout, "applicantEmail")}
              type="email"
            />
          )}
          {fieldShown(layout, "applicantSource") && (
            <TextField
              {...text("source")}
              error={
                checked && sourceMissing
                  ? p("اكتب المصدر.", "Write the source.")
                  : undefined
              }
              label={p("كيف عرف بالوظيفة", "How they heard of it")}
              maxLength={80}
              required={fieldRequired(layout, "applicantSource")}
            />
          )}
        </div>
        <TextAreaField
          {...text("note")}
          label={p("ملاحظة", "Note")}
          maxLength={1000}
        />
        {fieldShown(layout, "applicantCv") && (
          <FilePick
            isArabic={isArabic}
            label={p("السيرة الذاتية", "CV")}
            missing={
              checked && cvMissing
                ? p("أضف السيرة الذاتية.", "Add the CV.")
                : undefined
            }
            onChange={setCv}
            required={fieldRequired(layout, "applicantCv")}
            value={cv}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("إضافة", "Add")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
