import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export type TabItem<T extends string> = {
  id: T;
  label: ReactNode;
  // Small number after the label, such as pending requests.
  count?: number;
  // Lets a screen drop a tab that Settings or the user's permissions switch off.
  hidden?: boolean;
  disabled?: boolean;
};

export type TabsProps<T extends string> = {
  // Names the tab row for screen readers, such as "Leave views".
  label: string;
  // Unique on the screen; links the tabs to their TabPanel.
  idBase: string;
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  variant?: 'underline' | 'pill';
  className?: string;
};

const tabId = (idBase: string, id: string) => `${idBase}-tab-${id}`;
const panelId = (idBase: string) => `${idBase}-panel`;

// Tab row with the keyboard pattern people expect: one Tab stop, arrow keys move and select
// (mirrored in Arabic), Home and End jump to the first and last tab.
export function Tabs<T extends string>({ label, idBase, items, value, onChange, variant = 'underline', className = '' }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const visible = items.filter((item) => !item.hidden);
  const enabled = visible.filter((item) => !item.disabled);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (enabled.length === 0) return;
    const rtl = (list.current?.closest('[dir]')?.getAttribute('dir') ?? document.documentElement.dir) === 'rtl';
    const index = Math.max(0, enabled.findIndex((item) => item.id === value));
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = rtl ? index - 1 : index + 1;
    else if (event.key === 'ArrowLeft') next = rtl ? index + 1 : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;
    if (next === null) return;
    event.preventDefault();
    const target = enabled[(next + enabled.length) % enabled.length]!;
    onChange(target.id);
    document.getElementById(tabId(idBase, target.id))?.focus();
  };

  return (
    <div
      aria-label={label}
      className={`${variant === 'underline' ? 'flex gap-2 overflow-x-auto border-b border-slate-200' : 'flex flex-wrap gap-2'} ${className}`}
      onKeyDown={move}
      ref={list}
      role="tablist"
    >
      {visible.map((item) => {
        const selected = item.id === value;
        const look = variant === 'underline'
          ? `-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-bold ${selected ? 'border-violet-600 text-violet-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`
          : `rounded-xl px-3 py-2 text-sm font-bold ${selected ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`;
        return (
          <button
            aria-controls={panelId(idBase)}
            aria-selected={selected}
            className={`${look} disabled:cursor-not-allowed disabled:opacity-50`}
            disabled={item.disabled}
            id={tabId(idBase, item.id)}
            key={item.id}
            onClick={() => onChange(item.id)}
            role="tab"
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            {item.label}
            {item.count !== undefined && <span className="ms-1.5 rounded-full bg-slate-200/80 px-1.5 text-xs tabular-nums text-slate-700">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// The one panel that shows the selected tab's content.
export function TabPanel({ idBase, value, children, className = '' }: { idBase: string; value: string; children: ReactNode; className?: string }) {
  return (
    <div aria-labelledby={tabId(idBase, value)} className={className} id={panelId(idBase)} role="tabpanel">
      {children}
    </div>
  );
}
