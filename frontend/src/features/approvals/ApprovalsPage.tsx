import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiRequest } from '../../api/client';
import AppIcon from '../../shared/ui/AppIcon';
import { Button, SelectField, StatusBadge, TextAreaField, TextField } from '../../shared/ui/Controls';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState, InlineAlert, PageHeader } from '../../shared/ui/Primitives';
import { FilterBar, SearchField } from '../../shared/ui/SearchField';
import { TabPanel, Tabs } from '../../shared/ui/Tabs';
import Modal from '../../shared/ui/Modal';
import { notify } from '../../shared/ui/Toast';
import { formatAmount, formatCurrency, formatDate } from '../../shared/formatters';
import { registerRefresher } from '../../shared/liveSync/syncStore';
import { newIdempotencyKey } from '../hr/hrShared';
import { monthText } from '../targets/targetsShared';
import {
  APPROVAL_TYPE_ORDER, actionPath, linkRoute, needsIdempotencyKey,
  type ApprovalItem, type ApprovalStatus, type ApprovalType, type ApprovalsResponse,
} from './approvalTypes';

// APPROVALS-01: the approvals center (owner's screen, 2026-12-24): every request in the system that waits for an
// approval, in one list. Tabs for pending, approved, rejected and withdrawn; search by name or request number; a
// type filter and dates. The buttons call each feature's own routes, which check the permission and the rules again;
// contracts and payroll open their own screens. Built with the shared kit (Apple-style: one large title, a segmented
// control, grouped filters, one list).

type Props = { isArabic: boolean };
type Filters = { type: ApprovalType | ''; q: string; from: string; to: string };
const EMPTY: Filters = { type: '', q: '', from: '', to: '' };

// Dates, times and amounts inside an Arabic line keep their own left-to-right order, and an amount reads 10,000.00.
const keepOrder = (text: string) => text.replace(
  /\d{4}-\d{2}-\d{2}(?: → \d{4}-\d{2}-\d{2})?|\d{2}:\d{2} → \d{2}:\d{2}|(-?[\d,.]+)( [A-Z]{3})\b/g,
  (all: string, amount?: string, currency?: string) => `\u2066${amount && currency ? formatAmount(amount) + currency : all}\u2069`,
);

// What is asked for a whole month (a payroll, an advance, an allowance) names the month as its own page does.
const OF_A_MONTH: ApprovalType[] = ['PAYROLL', 'SALARY_ADVANCE', 'ALLOWANCE'];
const nameMonth = (row: ApprovalItem, text: string, isArabic: boolean) => (OF_A_MONTH.includes(row.type)
  ? text.replace(/(?<![\d-])\d{4}-\d{2}(?![\d-])/g, (month) => monthText(month, isArabic))
  : text);

export default function ApprovalsPage({ isArabic }: Props) {
  const w = words(isArabic);
  const locale = isArabic ? 'ar-EG' : 'en-GB';
  const [tab, setTab] = useState<ApprovalStatus>('PENDING');
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [data, setData] = useState<ApprovalsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ApprovalItem | null>(null);
  const [note, setNote] = useState('');
  const keys = useRef(new Map<string, string>());
  const money = (value: string, currency: string) => formatCurrency(value, currency, locale);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ status: tab });
    if (filters.type) params.set('type', filters.type);
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    try {
      setData(await apiRequest<ApprovalsResponse>(`/approvals?${params.toString()}`));
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : w.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [tab, filters, w.loadFailed]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => registerRefresher(load), [load]);

  async function act(item: ApprovalItem, action: 'approve' | 'reject' | 'withdraw', text = '') {
    const path = actionPath(item, action);
    if (!path) return;
    setBusyId(item.id);
    const keyName = `${item.id}:${action}`;
    const key = keys.current.get(keyName) ?? newIdempotencyKey();
    keys.current.set(keyName, key);
    try {
      const body = action === 'reject' || (item.type === 'LEAVE' && action === 'approve') || item.type === 'ATTENDANCE_CORRECTION'
        ? (text.trim() ? { note: text.trim() } : {})
        : {};
      const answer = await apiRequest<{ result?: { refund: { amount: string; currency: string } | null } | null }>(path, { method: 'POST', body, ...(needsIdempotencyKey(item, action) ? { headers: { 'Idempotency-Key': key } } : {}) });
      keys.current.delete(keyName);
      const refund = answer?.result?.refund;
      notify(refund ? w.refundNext(money(refund.amount, refund.currency)) : w.done(action, item), { tone: 'success' });
      setRejecting(null);
      setNote('');
      await load();
    } catch (actError) {
      if (actError instanceof ApiError && actError.status >= 400 && actError.status < 500) keys.current.delete(keyName);
      notify(actError instanceof ApiError ? actError.message : w.actFailed, { tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  const typeOptions = useMemo(() => APPROVAL_TYPE_ORDER.filter((type) => data?.types.includes(type)), [data]);
  const activeFilters = (filters.type ? 1 : 0) + (filters.q.trim() ? 1 : 0) + (filters.from ? 1 : 0) + (filters.to ? 1 : 0);

  const columns: DataTableColumn<ApprovalItem>[] = [
    {
      key: 'request',
      header: w.request,
      sortValue: (row) => row.subject,
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-2">
            <StatusBadge icon={null} tone="info">{w.type(row.type)}</StatusBadge>
            <span className="font-bold text-slate-900">{nameMonth(row, row.subject, isArabic)}</span>
            <span className="text-xs tabular-nums text-slate-400"><bdi dir="ltr">#{row.id.slice(0, 8)}</bdi></span>
          </p>
          {row.detail && <p className="text-xs text-slate-600">{keepOrder(nameMonth(row, row.detail, isArabic))}</p>}
          {row.amounts && <p className="text-xs tabular-nums text-slate-600">{w.estimate(money(row.amounts.credit, row.amounts.currency), money(row.amounts.fee, row.amounts.currency))}</p>}
          {row.reason && <p className="text-xs text-slate-500">{row.reason}</p>}
          {row.decisionNote && <p className="text-xs text-rose-700">{row.decisionNote}</p>}
        </div>
      ),
    },
    {
      key: 'by',
      header: w.requestedBy,
      sortValue: (row) => row.requestedBy?.name ?? '',
      cell: (row) => (
        <div className="text-sm">
          <p>{row.requestedBy?.name ?? w.unknown}</p>
          {row.branchName && <p className="text-xs text-slate-500">{row.branchName}</p>}
        </div>
      ),
    },
    {
      key: 'date',
      header: w.date,
      sortValue: (row) => row.requestedAt,
      cell: (row) => <span className="tabular-nums">{formatDate(row.requestedAt, locale, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>,
    },
    {
      key: 'status',
      header: w.status,
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} tone={row.status === 'PENDING' ? 'warning' : row.status === 'APPROVED' ? 'success' : row.status === 'REJECTED' ? 'danger' : 'neutral'}>{w.statusLabel(row.status)}</StatusBadge>
          {row.step && <p className="text-xs text-slate-500">{w.step(row.step)}</p>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: w.actions,
      align: 'end',
      cell: (row) => {
        const busy = busyId === row.id;
        return (
          <div className="flex flex-wrap justify-end gap-2">
            {row.actions.approve && <Button loading={busy} onClick={() => void act(row, 'approve')} size="sm">{w.approve(row)}</Button>}
            {row.actions.reject && <Button disabled={busy} onClick={() => { setRejecting(row); setNote(''); }} size="sm" variant="secondary">{w.reject}</Button>}
            {row.actions.withdraw && <Button disabled={busy} onClick={() => void act(row, 'withdraw')} size="sm" variant="tertiary">{w.withdraw}</Button>}
            <a className="inline-flex min-h-11 items-center rounded-ui-control px-3 text-xs font-semibold text-text-secondary hover:bg-surface-muted" href={linkRoute(row.link)}>{w.open(row)}</a>
          </div>
        );
      },
    },
  ];

  const noteOk = !rejecting?.rejectNeedsNote || note.trim().length >= 3;

  return (
    <div className="space-y-5">
      <PageHeader icon="approvals" eyebrow={w.crumb} title={w.title} description={w.description} />

      <Tabs
        idBase="approvals"
        items={[
          { id: 'PENDING', label: w.statusLabel('PENDING'), count: data?.pendingTotal ?? 0 },
          { id: 'APPROVED', label: w.statusLabel('APPROVED') },
          { id: 'REJECTED', label: w.statusLabel('REJECTED') },
          { id: 'CANCELLED', label: w.statusLabel('CANCELLED') },
        ]}
        label={w.tabs}
        onChange={setTab}
        value={tab}
        variant="pill"
      />

      <form onSubmit={(event) => { event.preventDefault(); setFilters(draft); }}>
        <FilterBar activeCount={activeFilters} label={w.filters} onReset={() => { setDraft(EMPTY); setFilters(EMPTY); }} resetLabel={w.reset}>
          <SearchField clearLabel={w.clear} label={w.search} onChange={(q) => setDraft((d) => ({ ...d, q }))} value={draft.q} />
          <SelectField label={w.typeLabel} onChange={(event) => setDraft((d) => ({ ...d, type: event.target.value as ApprovalType | '' }))} value={draft.type}>
            <option value="">{w.allTypes}</option>
            {typeOptions.map((type) => <option key={type} value={type}>{w.type(type)}</option>)}
          </SelectField>
          <TextField label={w.from} max={draft.to || undefined} onChange={(event) => setDraft((d) => ({ ...d, from: event.target.value }))} type="date" value={draft.from} />
          <TextField label={w.to} min={draft.from || undefined} onChange={(event) => setDraft((d) => ({ ...d, to: event.target.value }))} type="date" value={draft.to} />
          <Button type="submit" variant="secondary">{w.apply}</Button>
        </FilterBar>
      </form>

      {error && <InlineAlert action={<Button onClick={() => void load()} size="sm" variant="secondary">{w.retry}</Button>} message={error} />}

      <TabPanel idBase="approvals" value={tab}>
        <div className="rounded-ui-card border border-border-default bg-surface p-2 sm:p-4">
          <DataTable
            columns={columns}
            empty={<EmptyState description={w.emptyHint} icon={<AppIcon name="approvals" variant="tile" />} title={w.empty} />}
            isArabic={isArabic}
            label={w.title}
            loading={loading}
            rowKey={(row) => `${row.type}:${row.id}`}
            rows={data?.items ?? []}
          />
          {data?.truncated && <p className="px-2 pt-2 text-xs text-slate-500">{w.truncated}</p>}
        </div>
      </TabPanel>

      {rejecting && (
        <Modal closeLabel={w.close} onClose={() => setRejecting(null)} title={w.rejectTitle(rejecting.subject)}>
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (noteOk) void act(rejecting, 'reject', note); }}>
            <TextAreaField
              label={rejecting.rejectNeedsNote ? w.noteRequired : w.noteOptional}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
              required={rejecting.rejectNeedsNote}
              value={note}
            />
            <div className="flex justify-end gap-2">
              <Button onClick={() => setRejecting(null)} variant="secondary">{w.back}</Button>
              <Button disabled={!noteOk} loading={busyId === rejecting.id} type="submit" variant="danger">{w.confirmReject}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function words(ar: boolean) {
  const p = (a: string, e: string) => (ar ? a : e);
  const types: Record<ApprovalType, [string, string]> = {
    SUBSCRIPTION_TRANSFER: ['تحويل اشتراك', 'Subscription transfer'],
    SUBSCRIPTION_CANCEL: ['إلغاء اشتراك', 'Subscription cancel'],
    LEAVE: ['إجازة', 'Leave'],
    ATTENDANCE_CORRECTION: ['تصحيح حضور', 'Attendance correction'],
    CONTRACT: ['عقد موظف', 'Staff contract'],
    PAYROLL: ['مسير رواتب', 'Payroll'],
    INVITE_OVERRIDE: ['تجاوز حد الدعوات', 'Invitation limit override'],
    EXPENSE: ['مصروف', 'Expense'],
    JOURNAL: ['قيد يدوي', 'Manual journal'],
    SHIFT_SWAP: ['تبديل وردية', 'Shift swap'],
    TIME_PERMIT: ['إذن', 'Time permit'],
    SALARY_ADVANCE: ['سلفة موظف', 'Salary advance'],
    OVERTIME: ['عمل إضافي', 'Overtime'],
    ALLOWANCE: ['بدل ثابت', 'Fixed allowance'],
  };
  const statuses: Record<ApprovalStatus, [string, string]> = {
    PENDING: ['معلق', 'Pending'],
    APPROVED: ['معتمد', 'Approved'],
    REJECTED: ['مرفوض', 'Rejected'],
    CANCELLED: ['ملغية', 'Withdrawn'],
  };
  return {
    crumb: p('لوحة التحكم › مركز الموافقات', 'Dashboard › Approvals center'),
    title: p('مركز الموافقات', 'Approvals center'),
    description: p('كل الطلبات التي تنتظر موافقة في مكان واحد: تحويل وإلغاء الاشتراكات، المصروفات والقيود اليدوية، الإجازات، تبديل الورديات والأذونات، تصحيح الحضور، العمل الإضافي، العقود والبدلات والسلف والرواتب.', 'Every request waiting for an approval, in one place: subscription transfers and cancels, expenses and manual journals, leave, shift swaps and permits, attendance corrections, overtime, contracts, allowances, salary advances and payroll.'),
    tabs: p('حالة الطلبات', 'Request status'),
    filters: p('البحث والتصفية', 'Search and filters'),
    search: p('ابحث بالاسم أو رقم الطلب', 'Search by name or request number'),
    clear: p('مسح', 'Clear'),
    typeLabel: p('النوع', 'Type'),
    allTypes: p('كل الأنواع', 'All types'),
    from: p('من', 'From'),
    to: p('إلى', 'To'),
    apply: p('تصفية', 'Filter'),
    reset: p('إعادة الضبط', 'Reset'),
    retry: p('إعادة المحاولة', 'Try again'),
    request: p('الطلب', 'Request'),
    requestedBy: p('طلب بواسطة', 'Requested by'),
    date: p('التاريخ', 'Date'),
    status: p('الحالة', 'Status'),
    actions: p('الإجراءات', 'Actions'),
    unknown: p('غير معروف', 'Unknown'),
    type: (type: ApprovalType) => (ar ? types[type][0] : types[type][1]),
    statusLabel: (status: ApprovalStatus) => (ar ? statuses[status][0] : statuses[status][1]),
    step: (step: NonNullable<ApprovalItem['step']>) => ({
      FIRST: p('بانتظار الموافقة الأولى', 'Waiting for the first approval'),
      FINAL: p('بانتظار الموافقة النهائية', 'Waiting for the final approval'),
      REVIEW: p('بانتظار المراجعة', 'Waiting for review'),
      APPROVE: p('بانتظار الاعتماد', 'Waiting for approval'),
    })[step],
    estimate: (credit: string, fee: string) => (ar ? `التقدير: يُعاد ${credit} ورسوم ${fee}` : `Estimate: ${credit} back, ${fee} fee`),
    approve: (item: ApprovalItem) => (item.step === 'FIRST' ? p('موافقة أولى', 'First approval') : p('موافقة', 'Approve')),
    reject: p('رفض', 'Reject'),
    withdraw: p('سحب', 'Withdraw'),
    open: (item: ApprovalItem) => (item.type === 'CONTRACT' || item.type === 'PAYROLL' ? p('فتح للقرار', 'Open to decide') : p('فتح', 'Open')),
    rejectTitle: (name: string) => (ar ? `رفض طلب ${name}` : `Reject the request for ${name}`),
    noteRequired: p('سبب الرفض (مطلوب)', 'Why it is rejected (required)'),
    noteOptional: p('ملاحظة (اختيارية)', 'Note (optional)'),
    back: p('رجوع', 'Back'),
    close: p('إغلاق', 'Close'),
    confirmReject: p('تأكيد الرفض', 'Confirm rejection'),
    empty: p('لا توجد طلبات.', 'No requests.'),
    emptyHint: p('ستظهر الطلبات الجديدة من تطبيق الموظفين وتطبيق الأعضاء هنا فور وصولها.', 'New requests from the staff and member apps show here as soon as they arrive.'),
    truncated: p('تظهر أحدث 200 طلب من كل نوع. ضيّق البحث بالتاريخ لرؤية الأقدم.', 'The newest 200 requests of each type show. Narrow the dates to see older ones.'),
    refundNext: (amount: string) => (ar ? `أُلغي الاشتراك. يمكن رد ${amount} من ملف العميل.` : `Subscription cancelled. ${amount} can be refunded from the member's profile.`),
    loadFailed: p('تعذر تحميل الطلبات.', 'Could not load the requests.'),
    actFailed: p('تعذر تنفيذ الإجراء.', 'Could not complete the action.'),
    done: (action: 'approve' | 'reject' | 'withdraw', item: ApprovalItem) => {
      if (action === 'reject') return p('رُفض الطلب.', 'Request rejected.');
      if (action === 'withdraw') return p('سُحب الطلب.', 'Request withdrawn.');
      return item.step === 'FIRST'
        ? p('تمت الموافقة الأولى، والطلب بانتظار الموافقة النهائية.', 'First approval given; the request waits for the final approval.')
        : p('تمت الموافقة.', 'Approved.');
    },
  };
}
