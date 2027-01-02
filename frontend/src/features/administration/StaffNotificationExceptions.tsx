import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { BellRing } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';

// NOTIF-RBAC-01: one employee's exceptions to the Roles group "الإشعارات والتنبيهات". Each alert kind follows the
// role, or is switched on or off for this employee only. Switching on never shows an alert from a screen the
// employee cannot open; the server enforces that, this panel only says so.
export type KnownReceiveKind = 'subscriptions' | 'leads' | 'cash' | 'whatsapp' | 'attendance' | 'leaves' | 'followups' | 'stock' | 'payroll' | 'contracts' | 'bookings' | 'expenses' | 'people' | 'feedback' | 'tasks' | 'shifts' | 'targets' | 'reviews' | 'accounting' | 'advances' | 'overtime' | 'inbox';
// NOTIF-HUB-01: a kind added on the server after this screen shows under the name the server sends.
export type ReceiveKind = KnownReceiveKind | (string & {});
export type PreferenceMode = 'ROLE' | 'ON' | 'OFF';
// SET-NOTIFY-05: clubOff says the club turned this kind off for everyone in Settings > notification centre.
export type NotificationPreference = { kind: ReceiveKind; label?: string; mode: PreferenceMode; hasScreen: boolean; fromRole: boolean; clubOff?: boolean; receives: boolean };

export const KIND_LABELS: Record<KnownReceiveKind, { ar: string; en: string }> = {
  subscriptions: { ar: 'الاشتراكات والتجديد', en: 'Subscriptions and renewals' },
  leads: { ar: 'العملاء المحتملون ومتابعة المبيعات', en: 'Leads and sales follow-up' },
  cash: { ar: 'الخزينة', en: 'Cash drawer' },
  whatsapp: { ar: 'أعطال واتساب', en: 'WhatsApp problems' },
  attendance: { ar: 'حضور الموظفين', en: 'Staff attendance' },
  leaves: { ar: 'إجازات الموظفين', en: 'Staff leave' },
  followups: { ar: 'متابعات الأعضاء', en: 'Member follow-ups' },
  stock: { ar: 'المخزون المنخفض', en: 'Low stock' },
  payroll: { ar: 'الرواتب', en: 'Payroll' },
  contracts: { ar: 'العقود بانتظار الاعتماد', en: 'Contracts waiting for approval' },
  bookings: { ar: 'حجوزات الخدمات', en: 'Service bookings' },
  expenses: { ar: 'مصروفات بانتظار الموافقة', en: 'Expenses waiting for approval' },
  people: { ar: 'شؤون الموظفين', en: 'Staff affairs' },
  feedback: { ar: 'الشكاوى والمقترحات', en: 'Complaints and suggestions' },
  tasks: { ar: 'مهام الفريق', en: 'Team tasks' },
  shifts: { ar: 'تبديل الورديات والأذونات', en: 'Shift swaps and permits' },
  targets: { ar: 'أهداف المبيعات والمدربين', en: "Sales and trainers' targets" },
  reviews: { ar: 'تقييمات الفريق والشارات', en: 'Team reviews and badges' },
  // ACC-02 journals, and since FIN-PAGES-01 depreciation, maintenance and budgets.
  accounting: { ar: 'المحاسبة والأصول والميزانيات', en: 'Accounting, assets and budgets' },
  advances: { ar: 'سلف الموظفين', en: 'Salary advances' },
  overtime: { ar: 'البدلات والعمل الإضافي', en: 'Allowances and overtime' },
  inbox: { ar: 'صندوق رسائل واتساب', en: 'WhatsApp inbox' },
};

export function kindName(item: NotificationPreference, isArabic: boolean): string {
  const known = KIND_LABELS[item.kind as KnownReceiveKind];
  if (known) return isArabic ? known.ar : known.en;
  return item.label ?? item.kind;
}

type Props = { userId: string; isArabic: boolean };

export default function StaffNotificationExceptions({ userId, isArabic }: Props) {
  const [items, setItems] = useState<NotificationPreference[] | null>(null);
  const [busyKind, setBusyKind] = useState<ReceiveKind | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await apiRequest<{ items: NotificationPreference[] }>(`/staff/${userId}/notification-preferences`);
      setItems(Array.isArray(result?.items) ? result.items : []);
    } catch (caught) {
      setError(caught instanceof ApiError || caught instanceof Error ? caught.message : (isArabic ? 'تعذر تحميل الإشعارات.' : 'Could not load alerts.'));
    }
  }, [userId, isArabic]);

  useEffect(() => { void load(); }, [load]);

  async function change(kind: ReceiveKind, mode: PreferenceMode) {
    setBusyKind(kind); setError('');
    try {
      const result = await apiRequest<{ items: NotificationPreference[] }>(`/staff/${userId}/notification-preferences`, { method: 'PUT', body: { preferences: [{ kind, mode }] } });
      setItems(result.items);
    } catch (caught) {
      setError(caught instanceof ApiError || caught instanceof Error ? caught.message : (isArabic ? 'تعذر حفظ الإعداد.' : 'Could not save.'));
    } finally {
      setBusyKind(null);
    }
  }

  const roleText = (fromRole: boolean) => isArabic
    ? `حسب الدور (${fromRole ? 'يستلمها' : 'لا يستلمها'})`
    : `Use role (${fromRole ? 'receives' : 'does not receive'})`;

  return (
    <div className="space-y-2 border-t border-slate-200 pt-3" data-testid="staff-notification-exceptions">
      <h4 className="flex items-center gap-2 font-bold"><BellRing className="h-4 w-4 text-slate-500" />{isArabic ? 'الإشعارات والتنبيهات لهذا الموظف' : 'Alerts for this employee'}</h4>
      <p className="text-xs text-slate-500">{isArabic
        ? 'إعداد الموظف يتقدم على صلاحيات الاستقبال في دوره. لا يمنح استخدام الميزة ولا يُظهر تنبيها من شاشة لا يملك صلاحيتها.'
        : 'An employee setting overrides the receive switches of their role. It grants no feature and never shows an alert from a screen they cannot open.'}</p>
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      {!items && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" />{isArabic ? 'جارٍ التحميل…' : 'Loading…'}</p>}
      {items?.map((item) => {
        const name = kindName(item, isArabic);
        return (
          <div className="grid gap-1 rounded-lg bg-white p-3 sm:grid-cols-[1fr_auto] sm:items-center" key={item.kind}>
            <div>
              <p className="text-sm font-semibold">{name}</p>
              <p className={`text-xs ${item.receives ? 'text-emerald-700' : 'text-slate-500'}`}>
                {item.receives ? (isArabic ? 'يستلمها الآن' : 'Receives it now') : (isArabic ? 'لا يستلمها الآن' : 'Does not receive it now')}
                {item.clubOff && (isArabic ? ' · موقوف للنادي كله من إعدادات مركز التنبيهات.' : ' · Turned off for the whole club in the notification centre settings.')}
                {!item.hasScreen && (isArabic ? ' · لا يملك صلاحية الشاشة التي يفتحها هذا التنبيه، فلن يظهر له حتى مع التشغيل.' : ' · Cannot open the screen this alert leads to, so it stays hidden even when on.')}
              </p>
            </div>
            <select
              aria-label={isArabic ? `استقبال ${name}` : `Receive ${name}`}
              className="form-control sm:w-56"
              disabled={busyKind !== null}
              onChange={(event) => void change(item.kind, event.target.value as PreferenceMode)}
              value={item.mode}
            >
              <option value="ROLE">{roleText(item.fromRole)}</option>
              <option value="ON">{isArabic ? 'تشغيل لهذا الموظف' : 'On for this employee'}</option>
              <option value="OFF">{isArabic ? 'إيقاف لهذا الموظف' : 'Off for this employee'}</option>
            </select>
          </div>
        );
      })}
    </div>
  );
}
