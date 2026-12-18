import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Search, ShieldCheck } from 'lucide-react';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { EmptyState, InlineAlert, LoadingState, PageHeader, Panel } from '../../shared/ui/Primitives';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';

type AuditRow = {
  id: string; createdAt: string; action: string; entity: string; entityId: string | null;
  actorUserId: string | null; actorRoles: string[]; requestId: string | null; data: unknown;
};
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
type Props = { isArabic: boolean };
const errorText = (error: unknown, fallback: string) => error instanceof ApiError || error instanceof Error ? error.message : fallback;
const dateText = (value: string, isArabic: boolean) => new Date(value).toLocaleString(isArabic ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });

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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECURITY"
        title={t.title}
        description={(branch?.name ?? '') + ' · ' + t.description}
      />
      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />{isArabic ? 'هذه الشاشة للقراءة فقط. لا يمكن تعديل سجلات التدقيق أو حذفها، ويحدد الخادم نطاق الفروع المسموح.' : 'This screen is read-only. Audit entries cannot be edited or deleted; the server enforces branch scope.'}</div>
      {error && <InlineAlert message={error} action={<button className="font-bold underline" onClick={() => void load(page)} type="button">{t.retry}</button>} />}
      {loading && <LoadingState label={isArabic ? 'جارٍ التحميل…' : 'Loading…'} />}
      <form className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_1fr_auto_auto]" onSubmit={submitFilters}>
        <label className="space-y-1 text-sm"><span>{t.entity}</span><input className="form-control" maxLength={60} placeholder="member / payment" value={entity} onChange={(event) => setEntity(event.target.value)} /></label>
        <label className="space-y-1 text-sm"><span>{t.entityId}</span><input className="form-control" maxLength={100} value={entityId} onChange={(event) => setEntityId(event.target.value)} /></label>
        <button className="primary-button self-end" disabled={loading} type="submit"><Search className="h-4 w-4" />{t.search}</button>
        <button className="secondary-button self-end" disabled={loading} onClick={clearFilters} type="button">{t.clear}</button>
      </form>
      <Panel className="space-y-4">
        <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-start text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-2">{t.date}</th><th className="p-2">{t.action}</th><th className="p-2">{t.entity}</th><th className="p-2">{t.entityId}</th><th className="p-2">{t.actor}</th><th className="p-2">{t.roles}</th><th className="p-2">{t.request}</th><th className="p-2">{t.payload}</th></tr></thead>
          <tbody>{data?.items.map((row) => <tr className="border-t border-slate-100" key={row.id}><td className="p-2">{dateText(row.createdAt,isArabic)}</td><td className="p-2 font-semibold">{row.action}</td><td className="p-2">{row.entity}</td><td className="p-2" dir="ltr">{row.entityId || '—'}</td><td className="p-2" dir="ltr">{row.actorUserId || '—'}</td><td className="p-2">{row.actorRoles?.join('، ') || '—'}</td><td className="p-2" dir="ltr">{row.requestId || '—'}</td><td className="p-2"><button className="secondary-button" onClick={() => setSelected(row)} type="button">{t.view}</button></td></tr>)}</tbody>
        </table></div>
        {!data?.items.length && !loading && <EmptyState>{t.empty}</EmptyState>}
        {data && <div className="flex items-center justify-between gap-3 text-xs text-slate-500"><span>{isArabic ? `صفحة ${data.page} من ${pages} · ${data.total} سجل` : `Page ${data.page} of ${pages} · ${data.total} records`}</span><div className="flex gap-2"><button className="secondary-button" disabled={page <= 1 || loading} onClick={() => void load(page - 1)} type="button"><ChevronRight className="h-4 w-4" />{t.previous}</button><button className="secondary-button" disabled={page >= pages || loading} onClick={() => void load(page + 1)} type="button">{t.next}<ChevronLeft className="h-4 w-4" /></button></div></div>}
      </Panel>
      {selected && <Panel className="space-y-3"><div className="flex items-center justify-between gap-3"><h2 className="font-extrabold">{t.payload}: {selected.action}</h2><button className="secondary-button" onClick={() => setSelected(null)} type="button">{t.close}</button></div><p className="text-sm text-slate-500">{selected.entity} · {selected.entityId || '—'} · {dateText(selected.createdAt,isArabic)}</p><pre className="max-h-[32rem] overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-100" dir="ltr">{JSON.stringify(selected.data ?? {}, null, 2)}</pre></Panel>}
    </div>
  );
}
