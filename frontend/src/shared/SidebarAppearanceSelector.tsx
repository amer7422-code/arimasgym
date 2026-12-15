import type { SidebarSide, SidebarTheme } from './sidebarPreference';

type SidebarAppearanceSelectorProps = {
  isArabic: boolean;
  theme: SidebarTheme;
  side: SidebarSide;
  onThemeChange: (theme: SidebarTheme) => void;
  onSideChange: (side: SidebarSide) => void;
};

const THEME_SWATCHES: Record<SidebarTheme, string> = {
  dark: '#1d2125',
  navy: '#0f172a',
  light: '#ffffff',
  glass: 'linear-gradient(135deg, rgba(255,255,255,0.95), rgba(203,213,225,0.55))',
};

function optionClass(selected: boolean): string {
  return `flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-sm transition hover:bg-slate-50 ${selected ? 'bg-slate-100 font-bold text-slate-900' : 'text-slate-600'}`;
}

export default function SidebarAppearanceSelector({ isArabic, theme, side, onThemeChange, onSideChange }: SidebarAppearanceSelectorProps) {
  const themeLabels: Record<SidebarTheme, string> = isArabic
    ? { dark: 'داكن', navy: 'كحلي ARIMAS', light: 'فاتح', glass: 'زجاجي شفاف' }
    : { dark: 'Dark', navy: 'ARIMAS navy', light: 'Light', glass: 'Clear glass' };
  // "start" is the reading-start edge: right in Arabic, left in English.
  const sideLabels: Record<SidebarSide, string> = isArabic
    ? { start: 'على اليمين', end: 'على اليسار' }
    : { start: 'On the left', end: 'On the right' };

  return (
    <div className="space-y-3">
      <div className="space-y-1" role="group" aria-label={isArabic ? 'لون القائمة الجانبية' : 'Sidebar color'}>
        <p className="px-2 text-xs font-bold text-slate-500">{isArabic ? 'لون القائمة الجانبية' : 'Sidebar color'}</p>
        {(['dark', 'navy', 'light', 'glass'] as const).map((option) => (
          <button aria-pressed={theme === option} className={optionClass(theme === option)} key={option} onClick={() => onThemeChange(option)} type="button">
            <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full ring-1 ring-slate-300" style={{ background: THEME_SWATCHES[option] }} />
            {themeLabels[option]}
          </button>
        ))}
      </div>
      <div className="space-y-1" role="group" aria-label={isArabic ? 'موضع القائمة الجانبية' : 'Sidebar position'}>
        <p className="px-2 text-xs font-bold text-slate-500">{isArabic ? 'موضع القائمة الجانبية' : 'Sidebar position'}</p>
        {(['start', 'end'] as const).map((option) => (
          <button aria-pressed={side === option} className={optionClass(side === option)} key={option} onClick={() => onSideChange(option)} type="button">
            {sideLabels[option]}
          </button>
        ))}
      </div>
    </div>
  );
}
