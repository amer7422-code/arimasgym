import { PanelLeft, PanelRight } from 'lucide-react';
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

function tileClass(selected: boolean): string {
  return `flex min-w-0 flex-col items-center gap-2 rounded-2xl border p-3 text-center text-xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${selected ? 'border-slate-900 bg-slate-50 font-bold text-slate-900 shadow-sm' : 'border-slate-200 text-slate-600'}`;
}

/** A small picture of a sidebar in that colour: a panel with menu lines and the current page. */
function SidebarSwatch({ theme }: { theme: SidebarTheme }) {
  const darkInk = theme === 'dark' || theme === 'navy';
  const line = darkInk ? 'bg-white/35' : 'bg-slate-300';
  const active = darkInk ? 'bg-white' : 'bg-slate-900';
  return (
    <span aria-hidden="true" className="flex h-12 w-9 flex-col gap-1 rounded-lg p-1.5 ring-1 ring-slate-300" data-keep-light="" style={{ background: THEME_SWATCHES[theme] }}>
      <span className={`h-1 w-4 rounded-full ${line}`} />
      <span className={`h-1.5 w-full rounded ${active}`} />
      <span className={`h-1 w-5 rounded-full ${line}`} />
      <span className={`h-1 w-4 rounded-full ${line}`} />
    </span>
  );
}

export default function SidebarAppearanceSelector({ isArabic, theme, side, onThemeChange, onSideChange }: SidebarAppearanceSelectorProps) {
  const themeLabels: Record<SidebarTheme, string> = isArabic
    ? { dark: 'داكن', navy: 'كحلي ARIMAS', light: 'فاتح', glass: 'زجاجي شفاف' }
    : { dark: 'Dark', navy: 'ARIMAS navy', light: 'Light', glass: 'Clear glass' };
  // "start" is the reading-start edge: right in Arabic, left in English.
  const sideLabels: Record<SidebarSide, string> = isArabic
    ? { start: 'على اليمين', end: 'على اليسار' }
    : { start: 'On the left', end: 'On the right' };
  // The icon shows the panel on the side it will sit on screen.
  const sideIcon = (option: SidebarSide) => ((option === 'start') === isArabic ? PanelRight : PanelLeft);

  return (
    <div className="space-y-4">
      <div role="group" aria-label={isArabic ? 'لون القائمة الجانبية' : 'Sidebar color'}>
        <p className="pb-2 text-xs font-bold text-slate-500">{isArabic ? 'لون القائمة الجانبية' : 'Sidebar color'}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(['dark', 'navy', 'light', 'glass'] as const).map((option) => (
            <button aria-pressed={theme === option} className={tileClass(theme === option)} key={option} onClick={() => onThemeChange(option)} type="button">
              <SidebarSwatch theme={option} />
              <span className="truncate">{themeLabels[option]}</span>
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label={isArabic ? 'موضع القائمة الجانبية' : 'Sidebar position'}>
        <p className="pb-2 text-xs font-bold text-slate-500">{isArabic ? 'موضع القائمة الجانبية' : 'Sidebar position'}</p>
        <div className="grid grid-cols-2 gap-2 sm:max-w-xs">
          {(['start', 'end'] as const).map((option) => {
            const Icon = sideIcon(option);
            return (
              <button aria-pressed={side === option} className={tileClass(side === option)} key={option} onClick={() => onSideChange(option)} type="button">
                <Icon className="h-7 w-7" aria-hidden="true" />
                <span>{sideLabels[option]}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
