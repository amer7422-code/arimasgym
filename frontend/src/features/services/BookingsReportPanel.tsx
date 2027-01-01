import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { BarChart3 } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { formatAmount, formatCurrency } from '../../shared/formatters';
import { Panel } from '../../shared/ui/Primitives';
import { ChartKey, PartsBar } from '../../shared/ui/Charts';
import { LevelBar, Monogram } from '../../shared/ui/Shapes';
import { errorText, localToday, query, STATUS_LABELS, type BookingStatus } from './servicesShared';

// SRV-03: the branch's bookings over a period of at most three months: how many by status, which services and which
// specialists, the net service revenue (invoices less credit notes), free units used and freeze days sold. Shown to
// report.view with service.booking.read when the Settings button "bookings report" is shown; the server checks again.

type Report = {
  from: string;
  to: string;
  currency: string;
  byStatus: Record<BookingStatus, number>;
  byService: { serviceId: string; name: string; bookings: number; completed: number; revenue: string }[];
  bySpecialist: { specialistId: string; name: string | null; completed: number }[];
  revenue: string;
  freeUnitsUsed: number;
  freezeSales: { count: number; days: number; total: string };
};

export default function BookingsReportPanel({ isArabic, branchId }: { isArabic: boolean; branchId: string }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const today = localToday();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setReport(await apiRequest<Report>(`/service-bookings/report${query({ branchId, from, to })}`));
    } catch (reason) {
      setError(errorText(reason, pick('تعذر تحميل التقرير.', 'Could not load the report.')));
    } finally {
      setBusy(false);
    }
  }

  const statuses = Object.keys(STATUS_LABELS) as BookingStatus[];
  const mostBookings = Math.max(1, ...(report?.byService.map((s) => s.bookings) ?? []));
  const mostSessions = Math.max(1, ...(report?.bySpecialist.map((p) => p.completed) ?? []));

  return (
    <Panel>
      <details>
        <summary className="flex cursor-pointer items-center gap-2 font-extrabold"><BarChart3 aria-hidden="true" className="h-4 w-4 text-slate-500" />{pick('تقرير الحجوزات', 'Bookings report')}</summary>
        <div className="mt-4 grid gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('من', 'From')}<input className="form-control" onChange={(e) => e.target.value && setFrom(e.target.value)} type="date" value={from} /></label>
            <label className="grid gap-1 text-sm font-bold text-slate-700">{pick('إلى', 'To')}<input className="form-control" onChange={(e) => e.target.value && setTo(e.target.value)} type="date" value={to} /></label>
            <button className="primary-button" disabled={busy || to < from} onClick={() => void run()} type="button">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{pick('عرض', 'Show')}</button>
          </div>
          <p className="text-xs text-slate-500">{pick('ثلاثة أشهر كحد أقصى.', 'Three months at most.')}</p>
          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
          {report && (
            <div className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{pick('إيراد الخدمات الصافي', 'Net service revenue')}</p><p className="mt-1 font-black tabular-nums" dir="ltr">{formatCurrency(report.revenue, report.currency)}</p></div>
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{pick('وحدات مجانية استُخدمت', 'Free units used')}</p><p className="mt-1 font-black tabular-nums">{report.freeUnitsUsed}</p></div>
                <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{pick('أيام تجميد مُباعة', 'Freeze days sold')}</p><p className="mt-1 font-black tabular-nums">{pick(`${report.freezeSales.days} يوماً في ${report.freezeSales.count} بيع`, `${report.freezeSales.days} days in ${report.freezeSales.count} sales`)} <span className="text-sm font-bold text-slate-500" dir="ltr">({formatAmount(report.freezeSales.total)})</span></p></div>
              </div>
              <PartsBar values={statuses.map((s) => report.byStatus[s] ?? 0)} />
              <ul className="flex flex-wrap gap-2 text-sm">
                {statuses.map((s, index) => <li className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 font-bold" key={s}><ChartKey index={index} /><span>{isArabic ? STATUS_LABELS[s].ar : STATUS_LABELS[s].en}: <span className="tabular-nums">{report.byStatus[s] ?? 0}</span></span></li>)}
              </ul>
              {report.byService.length > 0 && (
                <table className="w-full text-sm">
                  <thead><tr className="text-start text-slate-500"><th className="p-2 text-start">{pick('الخدمة', 'Service')}</th><th className="p-2 text-start">{pick('الحجوزات', 'Bookings')}</th><th className="p-2 text-start">{pick('حضر', 'Done')}</th><th className="p-2 text-start">{pick('الإيراد', 'Revenue')}</th></tr></thead>
                  <tbody>{report.byService.map((s) => <tr className="border-t border-slate-100" key={s.serviceId}><td className="p-2 font-bold">{s.name}</td><td className="p-2 tabular-nums">{s.bookings}{report.byService.length > 1 && <LevelBar kind="compare" max={mostBookings} value={s.bookings} />}</td><td className="p-2 tabular-nums">{s.completed}</td><td className="p-2 tabular-nums" dir="ltr">{formatAmount(s.revenue)}</td></tr>)}</tbody>
                </table>
              )}
              {report.bySpecialist.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-bold text-slate-600">{pick('جلسات منجزة لكل أخصائي', 'Completed sessions per specialist')}</p>
                  <ul className="grid gap-1 text-sm">{report.bySpecialist.map((p) => <li className="rounded-xl bg-slate-50 px-3 py-2" key={p.specialistId}><span className="flex items-center justify-between gap-3">{p.name ? <span className="person-name"><Monogram name={p.name} />{p.name}</span> : <span>—</span>}<span className="tabular-nums font-bold">{p.completed}</span></span>{report.bySpecialist.length > 1 && <LevelBar kind="compare" max={mostSessions} value={p.completed} />}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </div>
      </details>
    </Panel>
  );
}
