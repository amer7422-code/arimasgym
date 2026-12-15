import type { MouseEventHandler } from 'react';
import type { AccentMode } from './accentPreference';

export type { AccentMode } from './accentPreference';

type AccentModeSelectorProps = {
  mode: AccentMode;
  isArabic: boolean;
  onChange: (mode: AccentMode) => void;
};

const OPTIONS: { mode: AccentMode; ar: string; en: string }[] = [
  { mode: 'current', ar: 'النمط الحالي', en: 'Current style' },
  { mode: 'functional', ar: 'الألوان الوظيفية الهادئة', en: 'Functional accent colors' },
  { mode: 'liquid', ar: 'الزجاج السائل', en: 'Liquid glass' },
];

export default function AccentModeSelector({ mode, isArabic, onChange }: AccentModeSelectorProps) {
  const choose = (nextMode: AccentMode): MouseEventHandler<HTMLButtonElement> => () => onChange(nextMode);

  return (
    <div className="space-y-1" role="group" aria-label={isArabic ? 'اختيار نمط الألوان' : 'Choose color style'}>
      {OPTIONS.map((option) => (
        <button aria-pressed={mode === option.mode} className={`w-full rounded-xl px-3 py-2 text-start text-sm transition hover:bg-slate-50 ${mode === option.mode ? 'bg-slate-100 font-bold text-slate-900' : 'text-slate-600'}`} key={option.mode} onClick={choose(option.mode)} type="button">
          {isArabic ? option.ar : option.en}
        </button>
      ))}
    </div>
  );
}
