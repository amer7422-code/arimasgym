import { useId, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Search } from './solidGlyphs';

export type SearchFieldProps = {
  // Read by screen readers; shown as the placeholder too unless one is given.
  label: string;
  value: string;
  onChange: (value: string) => void;
  clearLabel: string;
  placeholder?: string;
  // Shows the label above the box instead of only to screen readers.
  showLabel?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
};

/** The round button at the end of a search box that empties it (APPLE-02). Its box needs `relative` and room at its end (`pe-10!`). */
export function ClearSearchButton({ shown, label, onClear }: { shown: boolean; label: string; onClear: () => void }) {
  if (!shown) return null;
  return (
    <button
      aria-label={label}
      className="search-clear absolute end-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      onClick={(event) => {
        // Typing goes on in the same box, so the keyboard of a phone stays open.
        const box = event.currentTarget.parentElement?.querySelector('input');
        onClear();
        box?.focus();
      }}
      type="button"
    >
      <X aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

// Search box with the magnifier, a clear button once something is typed, and Escape to clear.
// Keeps type="search" so existing tests and browser behaviour stay the same.
export function SearchField({ label, value, onChange, clearLabel, placeholder, showLabel = false, autoFocus, disabled, className = '' }: SearchFieldProps) {
  const id = useId();
  return (
    <div className={`grid gap-1 ${className}`}>
      <label className={showLabel ? 'text-sm font-bold text-slate-700' : 'sr-only'} htmlFor={id}>{label}</label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          autoComplete="off"
          autoFocus={autoFocus}
          className="kit-search form-control ps-9! pe-10!"
          disabled={disabled}
          enterKeyHint="search"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && value) {
              event.preventDefault();
              event.stopPropagation();
              onChange('');
            }
          }}
          placeholder={placeholder ?? label}
          type="search"
          value={value}
        />
        <ClearSearchButton label={clearLabel} onClear={() => onChange('')} shown={value !== '' && !disabled} />
      </div>
    </div>
  );
}

export type FilterBarProps = {
  // Names the search area for screen readers.
  label: string;
  children: ReactNode;
  // How many filters differ from their default; shows the reset button when above zero.
  activeCount?: number;
  onReset?: () => void;
  resetLabel?: string;
  className?: string;
};

// Box that holds a screen's search field and filters, with one button that puts them all back. The first one takes the
// room that is left, unless it is a date: a date box keeps its own width beside the other one.
export function FilterBar({ label, children, activeCount = 0, onReset, resetLabel, className = '' }: FilterBarProps) {
  return (
    <section aria-label={label} className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`} role="search">
      <div className="grid gap-3 md:flex md:flex-wrap md:items-end md:[&>*]:min-w-40 md:[&>*:first-child:not(:has(>input[type=date]))]:flex-1">{children}</div>
      {onReset && resetLabel && activeCount > 0 && (
        <div className="mt-3 flex justify-end">
          <button className="text-sm font-bold text-violet-700 hover:underline" onClick={onReset} type="button">{resetLabel} ({activeCount})</button>
        </div>
      )}
    </section>
  );
}
