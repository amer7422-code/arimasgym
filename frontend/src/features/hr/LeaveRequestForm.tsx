import { useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { CalendarPlus } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';
import { errorText, isoDay, leaveDayCount, type LeaveBalance, type LeaveRequest, type LeaveType, type PlanEmployee } from './hrShared';

// HR-LEAVES-04: a request for whole calendar days. Without an employee list it is the reader's own request, which waits
// for a manager; with one (a holder of hr.leaves.approve) it is leave added for that employee and approved at once.

type Props = {
  isArabic: boolean;
  types: LeaveType[];
  branches: { id: string; name: string }[];
  employees?: PlanEmployee[];
  balances?: LeaveBalance[];
  onDone: (message: string, request: LeaveRequest) => void;
  onCancel?: () => void;
};

export function LeaveRequestForm({ isArabic, types, branches, employees, balances, onDone, onCancel }: Props) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const today = isoDay(new Date());
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [employeeId, setEmployeeId] = useState('');
  const [typeId, setTypeId] = useState(types[0]?.id ?? '');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const forOther = employees !== undefined;
  const days = leaveDayCount(startsOn, endsOn);
  const type = types.find((t) => t.id === typeId);
  const balance = balances?.find((b) => b.leaveTypeId === typeId);
  const sameYear = startsOn.slice(0, 4) === endsOn.slice(0, 4);
  const valid = Boolean(branchId && typeId && days > 0 && sameYear && reason.trim().length >= 3 && (!forOther || employeeId));

  async function submit() {
    setBusy(true); setError(null);
    try {
      const request = await apiRequest<LeaveRequest>('/hr/leaves', {
        method: 'POST',
        body: { branchId, leaveTypeId: typeId, startsOn, endsOn, reason: reason.trim(), ...(forOther ? { employeeProfileId: employeeId } : {}) },
      });
      onDone(forOther
        ? pick(`سُجّلت إجازة ${request.employeeName} واعتُمدت (${request.days} يوم).`, `${request.employeeName}'s leave was added and approved (${request.days} days).`)
        : pick(`أُرسل طلب إجازتك (${request.days} يوم) وينتظر قرار المدير.`, `Your leave request (${request.days} days) was sent and waits for a manager.`), request);
    } catch (e) {
      setError(errorText(e, pick('تعذر حفظ الطلب.', 'Could not save the request.')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-extrabold">{forOther ? pick('إضافة إجازة لموظف', 'Add leave for an employee') : pick('طلب إجازة', 'Ask for leave')}</h3>
        {onCancel && <button aria-label={pick('إغلاق', 'Close')} className="icon-button" onClick={onCancel} type="button"><X className="h-4 w-4" /></button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {employees && <label className="space-y-1 text-sm"><span>{pick('الموظف', 'Employee')}</span>
          <select className="form-control" onChange={(e) => setEmployeeId(e.target.value)} value={employeeId}>
            <option value="">{pick('اختر موظفاً…', 'Choose a person…')}</option>
            {employees.map((e) => <option key={e.employeeProfileId} value={e.employeeProfileId}>{e.fullName}</option>)}
          </select>
        </label>}
        {branches.length > 1 && <label className="space-y-1 text-sm"><span>{pick('الفرع', 'Branch')}</span>
          <select className="form-control" onChange={(e) => setBranchId(e.target.value)} value={branchId}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>}
        <label className="space-y-1 text-sm"><span>{pick('نوع الإجازة', 'Leave type')}</span>
          <select className="form-control" onChange={(e) => setTypeId(e.target.value)} value={typeId}>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name}{t.paid ? '' : pick(' (بدون أجر)', ' (unpaid)')}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>{pick('من', 'From')}</span><input className="form-control" onChange={(e) => { setStartsOn(e.target.value); if (e.target.value > endsOn) setEndsOn(e.target.value); }} type="date" value={startsOn} /></label>
        <label className="space-y-1 text-sm"><span>{pick('إلى', 'To')}</span><input className="form-control" min={startsOn} onChange={(e) => setEndsOn(e.target.value)} type="date" value={endsOn} /></label>
        <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-3"><span>{pick('السبب', 'Reason')}</span><input className="form-control" maxLength={300} onChange={(e) => setReason(e.target.value)} value={reason} /></label>
      </div>
      <p className="text-sm text-slate-600">
        {days > 0 ? pick(`${days} يوم تقويمي`, `${days} calendar days`) : pick('اختر تاريخاً صحيحاً.', 'Choose valid dates.')}
        {!sameYear && <span className="ms-2 text-rose-700">{pick('قسّم الطلب عند بداية السنة الجديدة.', 'Split the request at the new year.')}</span>}
        {type && balance && balance.remaining !== null && <span className="ms-2">{pick(`المتبقي من ${type.name}: ${balance.remaining} من ${balance.allowance}`, `${type.name} left: ${balance.remaining} of ${balance.allowance}`)}</span>}
      </p>
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      <button className="primary-button" disabled={busy || !valid} onClick={() => void submit()} type="button">
        {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
        {forOther ? pick('إضافة واعتماد', 'Add and approve') : pick('إرسال الطلب', 'Send the request')}
      </button>
    </section>
  );
}
