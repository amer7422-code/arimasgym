import type { MouseEventHandler } from 'react';
import type { AccentMode } from './accentPreference';

export type { AccentMode } from './accentPreference';

type AccentModeSelectorProps = {
  mode: AccentMode;
  isArabic: boolean;
  onChange: (mode: AccentMode) => void;
  /** The club identity style can be chosen once an identity has been generated. */
  clubAvailable?: boolean;
  /** Shows the chosen style without letting it change (staff who are not the owner). */
  readOnly?: boolean;
};

const OPTIONS: { mode: AccentMode; ar: string; en: string }[] = [
  { mode: 'current', ar: 'النمط الحالي', en: 'Current style' },
  { mode: 'functional', ar: 'الألوان الوظيفية الهادئة', en: 'Functional accent colors' },
  { mode: 'liquid', ar: 'الزجاج السائل (الافتراضي)', en: 'Liquid glass (default)' },
  { mode: 'club', ar: 'هوية النادي', en: 'Club identity' },
];

export default function AccentModeSelector({ mode, isArabic, onChange, clubAvailable = false, readOnly = false }: AccentModeSelectorProps) {
  const choose = (nextMode: AccentMode): MouseEventHandler<HTMLButtonElement> => () => onChange(nextMode);

  return (
    <div className="space-y-1" role="group" aria-label={isArabic ? 'اختيار نمط الألوان' : 'Choose color style'}>
      {OPTIONS.map((option) => (
        <button aria-pressed={mode === option.mode} className={`w-full rounded-xl px-3 py-2 text-start text-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${mode === option.mode ? 'bg-slate-100 font-bold text-slate-900' : 'text-slate-600'}`} disabled={readOnly || (option.mode === 'club' && !clubAvailable)} key={option.mode} onClick={choose(option.mode)} title={option.mode === 'club' && !clubAvailable ? (isArabic ? 'ولّد هوية النادي أولًا' : 'Generate the club identity first') : undefined} type="button">
          {isArabic ? option.ar : option.en}
        </button>
      ))}
    </div>
  );
}
