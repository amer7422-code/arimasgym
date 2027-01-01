import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import AppIcon from "../../shared/ui/AppIcon";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { DataTable, type DataTableColumn } from "../../shared/ui/DataTable";
import { EmptyState, InlineAlert } from "../../shared/ui/Primitives";
import { FilterBar } from "../../shared/ui/SearchField";
import { Monogram } from "../../shared/ui/Shapes";
import { notify } from "../../shared/ui/Toast";
import { isoDay, query, type PlanEmployee } from "../hr/hrShared";
import { send, stepKeys } from "../inventory/inventoryShared";
import {
  LEVELS,
  LEVEL_KEYS,
  dayText,
  momentText,
  peopleError,
  say,
  useBranchStaff,
  warningState,
  type Page,
  type Warning,
  type WarningLevel,
} from "./peopleShared";

// HR-PEOPLE-09: warnings to the branch's staff. One is never deleted: a mistake is withdrawn with a reason.
const PAGE_SIZE = 20;
type Props = {
  branchId: string;
  isArabic: boolean;
  canIssue: boolean;
  layout: ScreenLayout;
};

export default function WarningsTab({
  branchId,
  isArabic,
  canIssue,
  layout,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const employees = useBranchStaff("/hr/warnings/staff", branchId, canIssue);
  const [data, setData] = useState<Page<Warning> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [counting, setCounting] = useState("1");
  const [page, setPage] = useState(1);
  const [issuing, setIssuing] = useState(false);
  const [shown, setShown] = useState<Warning | null>(null);
  const version = useRef(0);

  const load = useCallback(async () => {
    const mine = (version.current += 1);
    setLoading(true);
    try {
      const answer = await apiRequest<Page<Warning>>(
        `/hr/warnings${query({ branchId, counting, page: String(page), pageSize: String(PAGE_SIZE) })}`,
      );
      if (mine !== version.current) return;
      setData(answer);
      setError(null);
    } catch (reason) {
      if (mine === version.current)
        setError(
          peopleError(
            reason,
            isArabic,
            p("تعذر تحميل الإنذارات.", "Could not load the warnings."),
          ),
        );
    } finally {
      if (mine === version.current) setLoading(false);
    }
  }, [branchId, counting, page, isArabic]);
  useEffect(() => {
    void load();
  }, [load]);

  const issueButton = canIssue && (
    <Button onClick={() => setIssuing(true)}>
      {p("إنذار جديد", "New warning")}
    </Button>
  );
  const columns: DataTableColumn<Warning>[] = [
    {
      key: "employee",
      header: p("الموظف", "Employee"),
      cell: (row) => (
        <span className="flex items-center gap-3 font-bold">
          <Monogram name={row.employee.fullName} size="sm" />
          {row.employee.fullName}
        </span>
      ),
    },
    {
      key: "level",
      header: p("الدرجة", "Level"),
      cell: (row) => (
        <StatusBadge tone={LEVELS[row.level].tone}>
          {say(LEVELS[row.level], isArabic)}
        </StatusBadge>
      ),
    },
    {
      key: "date",
      header: p("تاريخ الواقعة", "Happened on"),
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">
          {dayText(row.happenedOn, isArabic)}
        </span>
      ),
    },
    {
      key: "state",
      header: p("الحالة", "Status"),
      cell: (row) => {
        const state = warningState(row);
        return (
          <StatusBadge tone={state.tone}>{say(state, isArabic)}</StatusBadge>
        );
      },
    },
    {
      key: "open",
      header: "",
      label: p("التفاصيل", "Details"),
      align: "end",
      cell: (row) => (
        <Button onClick={() => setShown(row)} size="sm" variant="secondary">
          {p("التفاصيل", "Details")}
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
      <FilterBar label={p("تصفية الإنذارات", "Filter warnings")}>
        <SelectField
          label={p("المعروض", "Show")}
          onChange={(event) => {
            setCounting(event.target.value);
            setPage(1);
          }}
          value={counting}
        >
          <option value="1">{p("السارية الآن", "Counting now")}</option>
          <option value="">{p("كل الإنذارات", "Every warning")}</option>
        </SelectField>
        {issueButton}
      </FilterBar>
      <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
        <DataTable
          columns={columns}
          empty={
            <EmptyState
              description={
                counting
                  ? p(
                      "لا إنذار سارياً في هذا الفرع.",
                      "No warning counts at this branch now.",
                    )
                  : p(
                      "لم يصدر إنذار في هذا الفرع.",
                      "No warning was issued at this branch.",
                    )
              }
              icon={<AppIcon name="people" variant="tile" />}
              title={p("لا إنذارات", "No warnings")}
            />
          }
          isArabic={isArabic}
          label={p("الإنذارات", "Warnings")}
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
      {shown && (
        <Modal
          closeLabel={p("إغلاق", "Close")}
          onClose={() => setShown(null)}
          title={`${say(LEVELS[shown.level], isArabic)}: ${shown.employee.fullName}`}
        >
          <WarningDetails
            isArabic={isArabic}
            onChanged={(row) => {
              setShown(row);
              void load();
            }}
            row={shown}
          />
        </Modal>
      )}
      {issuing && (
        <IssueModal
          branchId={branchId}
          employees={employees}
          isArabic={isArabic}
          layout={layout}
          onClose={() => setIssuing(false)}
          onSaved={() => {
            setIssuing(false);
            notify(
              p(
                "صدر الإنذار، ويظهر للموظف في حسابه.",
                "Warning issued. The employee sees it in their account.",
              ),
              { tone: "success" },
            );
            void load();
          }}
        />
      )}
    </div>
  );
}

/** One warning in full, with the button to withdraw it for whoever may. */
export function WarningDetails({
  row,
  isArabic,
  onChanged,
}: {
  row: Warning;
  isArabic: boolean;
  onChanged: (row: Warning) => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [busy, setBusy] = useState(false);
  const state = warningState(row);

  async function withdraw() {
    const reason = await askText({
      title: p("سحب الإنذار؟", "Withdraw the warning?"),
      message: p(
        "يبقى الإنذار في السجل مع سبب السحب ولا يسري بعد الآن.",
        "The warning stays on record with the reason and no longer counts.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
      confirmLabel: p("سحب الإنذار", "Withdraw the warning"),
    });
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const answer = await apiRequest<Warning>(
        `/hr/warnings/${encodeURIComponent(row.id)}/withdraw`,
        { method: "POST", body: { reason: reason.trim() } },
      );
      notify(p("سُحب الإنذار.", "Warning withdrawn."), { tone: "success" });
      onChanged(answer);
    } catch (caught) {
      notify(
        peopleError(
          caught,
          isArabic,
          p("تعذر سحب الإنذار.", "Could not withdraw the warning."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={state.tone}>{say(state, isArabic)}</StatusBadge>
        <span className="text-slate-500">
          {p("الواقعة", "Happened")} {dayText(row.happenedOn, isArabic)}
          {row.endsOn &&
            ` · ${p("يسري حتى", "counts until")} ${dayText(row.endsOn, isArabic)}`}
        </span>
      </p>
      <p className="whitespace-pre-line">{row.reason}</p>
      {row.requiredAction && (
        <p className="whitespace-pre-line">
          <strong>{p("المطلوب: ", "What to do: ")}</strong>
          {row.requiredAction}
        </p>
      )}
      <p className="text-xs text-slate-500">
        {p("أصدره", "Issued by")}{" "}
        {row.issuedBy.name ?? p("موظف", "a staff member")} ·{" "}
        {momentText(row.issuedAt, isArabic)}
      </p>
      {row.acknowledgedAt && (
        <p>
          {p("اطّلع عليه الموظف", "The employee saw it")}{" "}
          {momentText(row.acknowledgedAt, isArabic)}
          {row.employeeReply && (
            <span className="mt-1 block whitespace-pre-line">
              <strong>{p("رده: ", "Their answer: ")}</strong>
              {row.employeeReply}
            </span>
          )}
        </p>
      )}
      {row.status === "WITHDRAWN" && (
        <p>
          <strong>{p("سبب السحب: ", "Why it was withdrawn: ")}</strong>
          {row.withdrawnReason}
        </p>
      )}
      {row.canWithdraw && (
        <Button
          loading={busy}
          onClick={() => void withdraw()}
          variant="secondary"
        >
          {p("سحب الإنذار", "Withdraw the warning")}
        </Button>
      )}
    </div>
  );
}

function IssueModal({
  branchId,
  employees,
  isArabic,
  layout,
  onClose,
  onSaved,
}: {
  branchId: string;
  employees: PlanEmployee[] | null;
  isArabic: boolean;
  layout: ScreenLayout;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [keyFor] = useState(stepKeys);
  const [draft, setDraft] = useState({
    employeeProfileId: "",
    level: "VERBAL" as WarningLevel,
    happenedOn: isoDay(new Date()),
    reason: "",
    requiredAction: "",
    endsOn: "",
  });
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonOk = draft.reason.trim().length >= 5;
  const actionMissing =
    fieldRequired(layout, "warningAction") && !draft.requiredAction.trim();
  const endMissing = fieldRequired(layout, "warningEndsOn") && !draft.endsOn;

  async function save() {
    setChecked(true);
    if (
      !draft.employeeProfileId ||
      !draft.happenedOn ||
      !reasonOk ||
      actionMissing ||
      endMissing ||
      saving
    )
      return;
    setSaving(true);
    setError(null);
    const body = {
      branchId,
      employeeProfileId: draft.employeeProfileId,
      level: draft.level,
      happenedOn: draft.happenedOn,
      reason: draft.reason.trim(),
      requiredAction: draft.requiredAction.trim() || null,
      endsOn: draft.endsOn || null,
    };
    try {
      await send("/hr/warnings", body, keyFor("warning", body));
      onSaved();
    } catch (reason) {
      setError(
        peopleError(
          reason,
          isArabic,
          p("تعذر إصدار الإنذار.", "Could not issue the warning."),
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
      title={p("إنذار جديد", "New warning")}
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
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            error={
              checked && !draft.employeeProfileId
                ? p("اختر الموظف.", "Choose the employee.")
                : undefined
            }
            label={p("الموظف", "Employee")}
            name="employee"
            onChange={(event) =>
              setDraft((d) => ({ ...d, employeeProfileId: event.target.value }))
            }
            required
            value={draft.employeeProfileId}
          >
            <option value="">{p("اختر", "Choose")}</option>
            {(employees ?? []).map((e) => (
              <option key={e.employeeProfileId} value={e.employeeProfileId}>
                {e.fullName}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={p("الدرجة", "Level")}
            name="level"
            onChange={(event) =>
              setDraft((d) => ({
                ...d,
                level: event.target.value as WarningLevel,
              }))
            }
            required
            value={draft.level}
          >
            {LEVEL_KEYS.map((key) => (
              <option key={key} value={key}>
                {say(LEVELS[key], isArabic)}
              </option>
            ))}
          </SelectField>
          <TextField
            error={
              checked && !draft.happenedOn
                ? p("اكتب تاريخ الواقعة.", "Write the day it happened.")
                : undefined
            }
            label={p("تاريخ الواقعة", "Happened on")}
            name="happenedOn"
            onChange={(event) =>
              setDraft((d) => ({ ...d, happenedOn: event.target.value }))
            }
            required
            type="date"
            value={draft.happenedOn}
          />
          {fieldShown(layout, "warningEndsOn") && (
            <TextField
              error={
                checked && endMissing
                  ? p("اكتب آخر يوم يسري فيه.", "Write the last day it counts.")
                  : undefined
              }
              helpText={p(
                "بلا تاريخ يبقى سارياً.",
                "Without a date it counts for good.",
              )}
              label={p("يسري حتى", "Counts until")}
              name="endsOn"
              onChange={(event) =>
                setDraft((d) => ({ ...d, endsOn: event.target.value }))
              }
              required={fieldRequired(layout, "warningEndsOn")}
              type="date"
              value={draft.endsOn}
            />
          )}
        </div>
        <TextAreaField
          error={
            checked && !reasonOk
              ? p("اكتب ما حدث.", "Write what happened.")
              : undefined
          }
          label={p("ما حدث", "What happened")}
          maxLength={1000}
          name="reason"
          onChange={(event) =>
            setDraft((d) => ({ ...d, reason: event.target.value }))
          }
          required
          value={draft.reason}
        />
        {fieldShown(layout, "warningAction") && (
          <TextAreaField
            error={
              checked && actionMissing
                ? p("اكتب المطلوب منه.", "Write what they have to do.")
                : undefined
            }
            label={p("المطلوب من الموظف", "What the employee has to do")}
            maxLength={1000}
            name="requiredAction"
            onChange={(event) =>
              setDraft((d) => ({ ...d, requiredAction: event.target.value }))
            }
            required={fieldRequired(layout, "warningAction")}
            value={draft.requiredAction}
          />
        )}
        <p className="text-xs text-slate-500">
          {p(
            "يقرأ الموظف الإنذار في حسابه ويمكنه الرد. الإنذار لا يخصم من الراتب.",
            "The employee reads it in their account and may answer. A warning takes nothing from their pay.",
          )}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("إصدار الإنذار", "Issue the warning")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
