import type { MouseEventHandler } from 'react';

export type AccentMode = 'current' | 'functional';

type AccentModeSelectorProps = {
  mode: AccentMode;
  isArabic: boolean;
  onChange: (mode: AccentMode) => void;
};

export default function AccentModeSelector({ mode, isArabic, onChange }: AccentModeSelectorProps) {
  const choose = (nextMode: AccentMode): MouseEventHandler<HTMLButtonElement> => () => onChange(nextMode);

  return (
    <div className="space-y-1" role="group" aria-label={isArabic ? 'اختيار نمط الألوان' : 'Choose color style'}>
      <button aria-pressed={mode === 'current'} className={`w-full rounded-xl px-3 py-2 text-start text-sm transition hover:bg-slate-50 ${mode === 'current' ? 'bg-slate-100 font-bold text-slate-900' : 'text-slate-600'}`} onClick={choose('current')} type="button">
        {isArabic ? 'النمط الحالي' : 'Current style'}
      </button>
      <button aria-pressed={mode === 'functional'} className={`w-full rounded-xl px-3 py-2 text-start text-sm transition hover:bg-slate-50 ${mode === 'functional' ? 'bg-slate-100 font-bold text-slate-900' : 'text-slate-600'}`} onClick={choose('functional')} type="button">
        {isArabic ? 'الألوان الوظيفية الهادئة' : 'Functional accent colors'}
      </button>
    </div>
  );
}
