import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ShieldCheck, Search } from '../../shared/ui/solidGlyphs';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { activitySection, activityText, RECORD_KINDS, recordKindText } from '../../shared/activityWords';
import IconFrame from '../../shared/ui/IconFrame';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { InlineAlert, PageHeader, Panel } from '../../shared/ui/Primitives';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { formatDate } from '../../shared/formatters';
import { systemRoleName } from '../roles/roleNames';

type AuditRow = {
  id: string; createdAt: string; action: string; entity: string; entityId: string | null;
  actorUserId: string | null; actorRoles: string[]; requestId: string | null; data: unknown;
};
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
type Props = { isArabic: boolean };
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const dateText = (value: string, isArabic: boolean) => formatDate(value, isArabic ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });

/** What happened in words, with its section's drawing. The code stays under it for support. */
function ActivityName({ action, isArabic }: { action: string; isArabic: boolean }) {
  const text = activityText(action, isArabic);
  return (
    <span className="inline-flex items-center gap-2.5">
      <IconFrame className="shrink-0" name={activitySection(action)} size="sm" variant="white-surface" />
      <span>
        <span className="block font-semibold">{text}</span>
        {text !== action && <bdi className="block text-xs font-normal text-slate-500" dir="ltr">{action}</bdi>}
      </span>
    </span>
  );
}

export default function AuditPage({ isArabic }: Props) {
  const auth = useAuth();
  const branchId = auth.branchId;
  const activeBranch = useRef(branchId);
  activeBranch.current = branchId;
  const requestVersion = useRef(0);
  const branch = auth.branches.find((item) => item.id === branchId);
  const [entity, setEntity] = useState('');
  const [entityId, setEntityId] = useState('');
  const [query, setQuery] = useState({ entity: '', entityId: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<AuditRow> | null>(null);
  const [selected, setSelected] = useState<AuditRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = {
    title: isArabic ? 'سجل التدقيق' : 'Audit log',
    description: isArabic ? 'سجل قراءة فقط لتتبع الإجراءات والجهة المنفذة والبيانات المرتبطة بها.' : 'Read-only history of actions, actors and associated safe payloads.',
    entity: isArabic ? 'نوع الكيان' : 'Entity type',
    entityId: isArabic ? 'معرّف الكيان' : 'Entity ID',
    search: isArabic ? 'بحث' : 'Search',
    clear: isArabic ? 'مسح الفلاتر' : 'Clear filters',
    date: isArabic ? 'التاريخ' : 'Date',
    action: isArabic ? 'الإجراء' : 'Action',
    actor: isArabic ? 'المنفذ' : 'Actor',
    roles: isArabic ? 'الأدوار' : 'Roles',
    request: isArabic ? 'رقم الطلب' : 'Request ID',
    payload: isArabic ? 'البيانات' : 'Payload',
    view: isArabic ? 'عرض البيانات' : 'View payload',
    close: isArabic ? 'إغلاق' : 'Close',
    previous: isArabic ? 'السابق' : 'Previous',
    next: isArabic ? 'التالي' : 'Next',
    empty: isArabic ? 'لا توجد سجلات تدقيق مطابقة.' : 'No matching audit records.',
    retry: isArabic ? 'إعادة المحاولة' : 'Retry',
  };

  // A quiet reload (LIVE-SYNC-01) keeps the log on screen and never cancels a reload the staff member started.
  const load = useCallback(async (nextPage = 1, filters = query, quiet = false) => {
    if (!branchId) return;
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const params = new URLSearchParams({ branchId, page: String(nextPage), pageSize: '25' });
      if (filters.entity.trim()) params.set('entity', filters.entity.trim());
      if (filters.entityId.trim()) params.set('entityId', filters.entityId.trim());
      const result = await apiRequest<Page<AuditRow>>(`/audit-logs?${params.toString()}`);
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setData(result); setPage(result.page);
      if (quiet) setError(null);
    } catch (e) {
      if (quiet) throw e;
      if (version !== requestVersion.current || activeBranch.current !== branchId) return;
      setError(errorText(e, isArabic ? 'تعذر تحميل سجل التدقيق.' : 'Could not load audit log.'));
    } finally { if (!quiet && version === requestVersion.current && activeBranch.current === branchId) setLoading(false); }
  }, [branchId, isArabic, query]);

  useAutoRefresh(() => load(page, query, true), { enabled: !loading });

  useEffect(() => {
    activeBranch.current = branchId;
    requestVersion.current += 1;
    setData(null); setSelected(null); setPage(1);
    void load(1, query);
  }, [branchId, load, query]);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = { entity: entity.trim(), entityId: entityId.trim() };
    setQuery(next); setSelected(null);
  }

  function clearFilters() {
    setEntity(''); setEntityId(''); setQuery({ entity: '', entityId: '' }); setSelected(null);
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  // UI-KIT-01: the shared table sorts the page on screen by date, action, type or actor.
  const columns: DataTableColumn<AuditRow>[] = [
    { key: 'date', header: t.date, cell: (row) => dateText(row.createdAt, isArabic), sortValue: (row) => row.createdAt },
    { key: 'action', header: t.action, cell: (row) => <ActivityName action={row.action} isArabic={isArabic} />, sortValue: (row) => activityText(row.action, isArabic) },
    { key: 'entity', header: t.entity, cell: (row) => recordKindText(row.entity, isArabic), sortValue: (row) => recordKindText(row.entity, isArabic) },
    { key: 'entityId', header: t.entityId, cell: (row) => <bdi className="wrap-anywhere" dir="ltr">{row.entityId || '—'}</bdi> },
    { key: 'actor', header: t.actor, cell: (row) => <bdi className="wrap-anywhere" dir="ltr">{row.actorUserId || '—'}</bdi>, sortValue: (row) => row.actorUserId },
    { key: 'roles', header: t.roles, cell: (row) => row.actorRoles?.map((role) => systemRoleName(role, isArabic)).join(isArabic ? '، ' : ', ') || '—' },
    { key: 'request', header: t.request, cell: (row) => <bdi className="wrap-anywhere" dir="ltr">{row.requestId || '—'}</bdi> },
    { key: 'payload', header: t.payload, cell: (row) => <button className="secondary-button whitespace-nowrap" onClick={() => setSelected(row)} type="button">{t.view}</button> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader icon="audit"
        eyebrow={isArabic ? 'الأمان' : 'SECURITY'}
        title={t.title}
        description={(branch?.name ?? '') + ' · ' + t.description}
      />
      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />{isArabic ? 'هذه الشاشة للقراءة فقط. لا يمكن تعديل سجلات التدقيق أو حذفها، ويحدد الخادم نطاق الفروع المسموح.' : 'This screen is read-only. Audit entries cannot be edited or deleted; the server enforces branch scope.'}</div>
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => void load(page)} type="button">{t.retry}</button>} />}
      <form className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_1fr_auto_auto]" onSubmit={submitFilters}>
        <label className="space-y-1 text-sm"><span>{t.entity}</span><input className="form-control" maxLength={60} placeholder="member / payment" list="audit-record-kinds" value={entity} onChange={(event) => setEntity(event.target.value)} /></label>
        <datalist id="audit-record-kinds">{Object.keys(RECORD_KINDS).map((kind) => <option key={kind} value={kind}>{recordKindText(kind, isArabic)}</option>)}</datalist>
        <label className="space-y-1 text-sm"><span>{t.entityId}</span><input className="form-control" maxLength={100} value={entityId} onChange={(event) => setEntityId(event.target.value)} /></label>
        <button className="primary-button self-end" disabled={loading} type="submit"><Search className="h-4 w-4" />{t.search}</button>
        <button className="secondary-button self-end" disabled={loading} onClick={clearFilters} type="button">{t.clear}</button>
      </form>
      <Panel className="space-y-4">
        <DataTable
          columns={columns}
          empty={t.empty}
          isArabic={isArabic}
          label={t.title}
          loading={loading}
          minWidth="900px"
          pagination={data ? { page: data.page, pages, total: data.total, onPage: (next) => void load(next) } : undefined}
          rowKey={(row) => row.id}
          rows={data?.items ?? []}
        />
      </Panel>
      {selected && <Panel className="space-y-3"><div className="flex items-center justify-between gap-3"><h2 className="flex flex-wrap items-center gap-2 font-extrabold">{t.payload}: <ActivityName action={selected.action} isArabic={isArabic} /></h2><button className="secondary-button" onClick={() => setSelected(null)} type="button">{t.close}</button></div><p className="text-sm text-slate-500">{recordKindText(selected.entity, isArabic)} · {selected.entityId || '—'} · {dateText(selected.createdAt,isArabic)}</p><pre className="max-h-[32rem] overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-100" dir="ltr">{JSON.stringify(selected.data ?? {}, null, 2)}</pre></Panel>}
    </div>
  );
}
