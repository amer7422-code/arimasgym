import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Activity } from '../../shared/ui/solidGlyphs';
import { SkeletonRows } from '../../shared/liveSync/Skeleton';
import { useAutoRefresh } from '../../shared/liveSync/useAutoRefresh';
import { activitySection, activityText } from '../../shared/activityWords';
import IconFrame from '../../shared/ui/IconFrame';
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
    // SMALL-01: recorded on the file that stays.
    MEMBER_MERGED: ['دُمج ملف مكرر في ملف العضو', 'A duplicate file was merged into this one'],
    // SUB-TRANSFER-01.
    SUBSCRIPTION_TRANSFERRED_OUT: ['حوّل اشتراكه إلى عضو آخر', 'Gave their subscription to another member'],
    SUBSCRIPTION_TRANSFERRED_IN: ['استلم اشتراكاً محوَّلاً من عضو آخر', 'Received a subscription from another member'],
    SUBSCRIPTION_TRANSFER_REQUESTED: ['طُلب تحويل اشتراكه إلى عضو آخر', 'A transfer of their subscription was requested'],
    SUBSCRIPTION_TRANSFER_FIRST_APPROVED: ['الموافقة الأولى على تحويل اشتراكه', 'First approval of their subscription transfer'],
    // SUB-CANCEL-02
    SUBSCRIPTION_CANCEL_REQUESTED: ['طُلب إلغاء اشتراكه', 'Cancel of their subscription requested'],
    SUBSCRIPTION_CANCEL_FIRST_APPROVED: ['الموافقة الأولى على إلغاء اشتراكه', 'First approval of their subscription cancel'],
    SUBSCRIPTION_CANCEL_REJECTED: ['رُفض طلب إلغاء اشتراكه', 'Their subscription cancel request was rejected'],
    SUBSCRIPTION_CANCEL_REQUEST_WITHDRAWN: ['سُحب طلب إلغاء اشتراكه', 'Their subscription cancel request was withdrawn'],
    // SUB-START-01
    SUBSCRIPTION_FIRST_VISIT_STARTED: ['بدأ اشتراكه بأول حضور', 'Their subscription started on the first attendance'],
    SUBSCRIPTION_AUTO_STARTED: ['بدأ اشتراكه وحده لأنه لم يحضر', 'Their subscription started by itself because they did not come'],
    SUBSCRIPTION_TRANSFER_REJECTED: ['رُفض طلب تحويل اشتراكه', 'Their subscription transfer request was rejected'],
    SUBSCRIPTION_TRANSFER_REQUEST_CANCELLED: ['سُحب طلب تحويل اشتراكه', 'Their subscription transfer request was withdrawn'],
    SUBSCRIPTION_UPGRADED: ['رُقّي اشتراكه إلى باقة أخرى', 'Their subscription was upgraded to another package'],
    SUBSCRIPTION_DOWNGRADED: ['خُفّض اشتراكه إلى باقة أخرى', 'Their subscription was downgraded to another package'],
  };
  const label = labels[action];
  return label ? label[isArabic ? 0 : 1] : activityText(action, isArabic);
}

export default function MemberActivityTimeline({ memberId, branchId, isArabic }: Props) {
  const requestVersion = useRef(0);
  const [items, setItems] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // A quiet reload (LIVE-SYNC-01) keeps the timeline on screen and never cancels a reload the staff member started.
  const load = useCallback(async (quiet = false) => {
    const version = quiet ? requestVersion.current : ++requestVersion.current;
    if (!branchId) {
      setItems([]);
      setLoading(false);
      setError(isArabic ? 'لا يوجد فرع نشط.' : 'No active branch.');
      return;
    }
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const params = new URLSearchParams({
        branchId,
        entity: 'member',
        entityId: memberId,
        page: '1',
        pageSize: '10',
      });
      const result = await apiRequest<Page<AuditRow>>(`/audit-logs?${params.toString()}`);
      if (version === requestVersion.current) {
        setItems(result.items);
        if (quiet) setError(null);
      }
    } catch (reason) {
      if (quiet) throw reason;
      if (version === requestVersion.current) setError(errorText(reason, isArabic ? 'تعذر تحميل سجل نشاط العضو.' : 'Could not load member activity.'));
    } finally {
      if (!quiet && version === requestVersion.current) setLoading(false);
    }
  }, [branchId, isArabic, memberId]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  useAutoRefresh(() => load(true), { enabled: !loading });

  return (
    <section className="space-y-3 border-t border-slate-100 pt-4" aria-labelledby="member-activity-heading">
      <div className="flex items-center justify-between gap-3">
        <h3 id="member-activity-heading" className="flex items-center gap-2 font-extrabold"><Activity className="h-4 w-4" aria-hidden="true" />{isArabic ? 'سجل نشاط العضو' : 'Member activity'}</h3>
      </div>
      {loading ? (
        <SkeletonRows label={isArabic ? 'جارٍ تحميل سجل النشاط…' : 'Loading activity…'} rows={3} />
      ) : error ? (
        <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700" role="alert"><p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</p><button className="mt-2 font-bold underline" onClick={() => void load()} type="button">{isArabic ? 'إعادة المحاولة' : 'Retry'}</button></div>
      ) : items.length ? (
        <ol className="activity-list cascade-list space-y-3">
          {items.map((item) => (
            <li className="relative flex gap-3" key={item.id}>
              <IconFrame className="shrink-0" name={activitySection(item.action)} size="sm" variant="white-surface" />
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
