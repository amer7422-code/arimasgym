import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

// SUB-REASONS-01: the ready-made reasons for financial changes (Subscription settings → 10). They are read once per
// page load, and only when a reason field first shows. A reason button only fills the field: staff may still write
// another reason. If the lists cannot be read, every form keeps working as before.

export type ReasonMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';

export type FinancialReasons = {
  discountReasonMode: ReasonMode;
  discountReasons: string[];
  refundReasons: string[];
  creditNoteReasons: string[];
  saleCancelReasons: string[];
  sellerChangeReasons: string[];
  rescheduleReasonMode: ReasonMode;
  rescheduleReasons: string[];
};

export type ReasonList = 'discountReasons' | 'refundReasons' | 'creditNoteReasons' | 'saleCancelReasons' | 'sellerChangeReasons' | 'rescheduleReasons';

let cached: Promise<FinancialReasons | null> | null = null;

function load(): Promise<FinancialReasons | null> {
  if (!cached) {
    cached = Promise.resolve()
      .then(() => apiRequest<FinancialReasons>('/financial-reasons'))
      .then((value) => (value && Array.isArray(value.refundReasons) ? value : null))
      .catch(() => null);
  }
  return cached;
}

// For tests: forget the lists read so far.
export function resetFinancialReasons() {
  cached = null;
}

// The lists, or null until they load (and when they cannot be read).
export function useFinancialReasons(): FinancialReasons | null {
  const [reasons, setReasons] = useState<FinancialReasons | null>(null);
  useEffect(() => {
    let active = true;
    void load().then((value) => { if (active) setReasons(value); });
    return () => { active = false; };
  }, []);
  return reasons;
}

const CHIP = 'rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

function Chips({ reasons, onPick, disabled, label }: { reasons: string[]; onPick: (reason: string) => void; disabled?: boolean; label: string }) {
  if (reasons.length === 0) return null;
  return (
    <div aria-label={label} className="flex flex-wrap gap-1.5" role="group">
      {reasons.map((reason) => (
        <button className={CHIP} disabled={disabled} key={reason} onClick={() => onPick(reason)} type="button">{reason}</button>
      ))}
    </div>
  );
}

// The ready-made reasons of one money step, as buttons that fill the reason field.
export function ReasonChips({ list, onPick, disabled = false, isArabic }: { list: ReasonList; onPick: (reason: string) => void; disabled?: boolean; isArabic: boolean }) {
  const reasons = useFinancialReasons();
  return <Chips disabled={disabled} label={isArabic ? 'أسباب جاهزة' : 'Ready-made reasons'} onPick={onPick} reasons={reasons?.[list] ?? []} />;
}

// A reason field that follows its mode in Subscription settings → 10: hidden, optional or required. `fallback` is the
// mode used until the settings load (and when they cannot be read), so each form keeps its old behaviour.
export function ModeReasonField({
  mode, list, value, onChange, label, fallback, disabled = false, isArabic, name, maxLength = 500,
}: {
  mode: 'discountReasonMode' | 'rescheduleReasonMode'; list: ReasonList; value: string; onChange: (value: string) => void; label: string;
  fallback: ReasonMode; disabled?: boolean; isArabic: boolean; name: string; maxLength?: number;
}) {
  const reasons = useFinancialReasons();
  const current = reasons?.[mode] ?? fallback;
  if (current === 'HIDDEN') return null;
  const required = current === 'REQUIRED';
  return (
    <div className="grid gap-1.5">
      <label className="grid gap-1 text-sm font-bold text-slate-700">
        <span>{label}{required ? <span aria-hidden="true" className="text-rose-600"> *</span> : <span className="text-xs font-normal text-slate-500"> ({isArabic ? 'اختياري' : 'optional'})</span>}</span>
        <input className="form-control" disabled={disabled} maxLength={maxLength} name={name} onChange={(event) => onChange(event.target.value)} required={required} value={value} />
      </label>
      <Chips disabled={disabled} label={isArabic ? 'أسباب جاهزة' : 'Ready-made reasons'} onPick={onChange} reasons={reasons?.[list] ?? []} />
    </div>
  );
}

// Whether a reason must be written before saving, for forms that disable their save button.
export function useReasonRequired(mode: 'discountReasonMode' | 'rescheduleReasonMode', fallback: ReasonMode): boolean {
  const reasons = useFinancialReasons();
  return (reasons?.[mode] ?? fallback) === 'REQUIRED';
}
