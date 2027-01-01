import { useId, type ReactNode } from 'react';
import { PageIcon } from './PageIcon';
import type { AppIconName } from './AppIcon';
import { SkeletonRows } from '../liveSync/Skeleton';
import { Inbox } from './solidGlyphs';

type PageHeaderProps = {
  /** APPLE-08: the page's section icon. Required, so a new page can't open without one. */
  icon: AppIconName;
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
};

export function PageHeader({ icon, eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{eyebrow}</p>}
        <h1 className="mt-2 text-2xl font-black text-slate-950"><PageIcon name={icon} />{title}</h1>
        {description && <p className="mt-2 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

type InlineAlertProps = {
  message: string;
  action?: ReactNode;
};

export function InlineAlert({ message, action }: InlineAlertProps) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-800" role="alert">
      <span aria-hidden="true" className="mt-0.5 shrink-0 font-bold">!</span>
      <div className="min-w-0 flex-1">{message}{action && <span className="ms-3 inline-flex">{action}</span>}</div>
    </div>
  );
}

// LIVE-SYNC-01: keep the existing offline-aware skeleton and its public props.
export function LoadingState({ label, rows = 3 }: { label: string; rows?: number }) {
  return <SkeletonRows label={label} rows={rows} />;
}

export type EmptyStateProps = {
  title?: string;
  description?: string;
  /** Decorative illustration or icon; hidden from assistive technology. */
  icon?: ReactNode;
  /** Optional next step supplied by the owning screen. */
  action?: ReactNode;
  /** Legacy content slot retained for existing callers. */
  children?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, icon, action, children, className = '' }: EmptyStateProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      className={`grid justify-items-center gap-2 rounded-ui-card border border-border-default bg-surface px-5 py-8 text-center ${className}`.trim()}
    >
      {/* UI-ICONS-04: an empty state's icon stands on its own: white tile in the liquid glass style, drawing in its job
          colour. Other styles keep the grey tile. */}
      <span aria-hidden="true" className="app-icon-tile empty-symbol mb-1 grid size-11 place-items-center rounded-ui-card bg-surface-muted text-text-secondary">{icon ?? <Inbox className="h-6 w-6" />}</span>
      {title && <h2 className="text-base font-bold text-text-primary" id={titleId}>{title}</h2>}
      {description && <p className="max-w-prose text-sm leading-relaxed text-text-secondary">{description}</p>}
      {children && <div className="text-sm leading-relaxed text-text-secondary">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </section>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`.trim()}>{children}</section>;
}
