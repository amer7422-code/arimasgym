import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react';
import { ApiError, apiRequest } from '../../api/client';

type AuditRow = {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  actorUserId: string | null;
  actorRoles: string[];
};

type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

type Props = {
  memberId: string;
  branchId: string | null;
  isArabic: boolean;
};

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return fallback;
}

function actionText(action: string, isArabic: boolean): string {
  const labels: Record<string, [string, string]> = {
    MEMBER_CREATED: ['تم إنشاء ملف العضو', 'Member profile created'],
    MEMBER_UPDATED: ['تم تحديث بيانات العضو', 'Member profile updated'],
    MEMBER_TRANSFERRED: ['تم نقل العضو بين الفروع', 'Member transferred between branches'],
  };
  const label = labels[action];
  return label ? label[isArabic ? 0 : 1] : action;
}

export default function MemberActivityTimeline({ memberId, branchId, isArabic }: Props) {
  const [items, setItems] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!branchId) {
      setItems([]);
      setLoading(false);
      setError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        branchId,
        entity: 'member',
        entityId: memberId,
        page: '1',
        pageSize: '10',
      });
      const result = await apiRequest<Page<AuditRow>>(`/audit-logs?${params.toString()}`);
      setItems(result.items);
    } catch (reason) {
      setError(errorText(reason, isArabic ? 'تعذر تحميل سجل نشاط العضو.' : 'Could not load member activity.'));
    } finally {
      setLoading(false);
    }
  }, [branchId, isArabic, memberId]);

  useEffect(() => {
    let active = true;
    if (!branchId) {
      setItems([]);
      setLoading(false);
      setError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return () => { active = false; };
    }
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      branchId,
      entity: 'member',
      entityId: memberId,
      page: '1',
      pageSize: '10',
    });
    apiRequest<Page<AuditRow>>(`/audit-logs?${params.toString()}`)
      .then((result) => { if (active) setItems(result.items); })
      .catch((reason: unknown) => { if (active) setError(errorText(reason, isArabic ? 'تعذر تحميل سجل نشاط العضو.' : 'Could not load member activity.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branchId, isArabic, memberId]);

  return (
    <section className="space-y-3 border-t border-slate-100 pt-4" aria-labelledby="member-activity-heading">
      <div className="flex items-center justify-between gap-3">
        <h3 id="member-activity-heading" className="flex items-center gap-2 font-extrabold"><Activity className="h-4 w-4" aria-hidden="true" />{isArabic ? 'سجل نشاط العضو' : 'Member activity'}</h3>
        <button className="text-xs font-bold text-slate-600 underline underline-offset-4 disabled:opacity-50" disabled={loading} onClick={() => void load()} type="button"><RefreshCw className="me-1 inline h-3.5 w-3.5" />{isArabic ? 'تحديث' : 'Refresh'}</button>
      </div>
      {loading ? (
        <p className="flex items-center gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-500" role="status"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ تحميل سجل النشاط…' : 'Loading activity…'}</p>
      ) : error ? (
        <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700" role="alert"><p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</p><button className="mt-2 font-bold underline" onClick={() => void load()} type="button">{isArabic ? 'إعادة المحاولة' : 'Retry'}</button></div>
      ) : items.length ? (
        <ol className="space-y-3">
          {items.map((item) => (
            <li className="relative flex gap-3" key={item.id}>
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
              <div className="min-w-0 flex-1 rounded-xl bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-800">{actionText(item.action, isArabic)}</p>
                <p className="mt-1 text-xs text-slate-500">{new Date(item.createdAt).toLocaleString(isArabic ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                <p className="mt-1 text-xs text-slate-500">{isArabic ? 'بواسطة' : 'By'}: {item.actorRoles?.join('، ') || '—'}{item.actorUserId ? ` · ${item.actorUserId}` : ''}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">{isArabic ? 'لا توجد أحداث مسجلة لهذا العضو.' : 'No activity has been recorded for this member.'}</p>
      )}
    </section>
  );
}
