import type { ReactNode } from 'react';
import { SkeletonRows } from '../liveSync/Skeleton';

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
};

export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-bold uppercase tracking-wider text-text-muted">{eyebrow}</p>}
        <h1 className="mt-2 text-2xl font-black text-text-primary">{title}</h1>
        {description && <p className="mt-2 text-sm text-text-secondary">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

type InlineAlertProps = {
  message: string;
  action?: ReactNode;
};

export function InlineAlert({ message, action }: InlineAlertProps) {
  return (
    <div className="flex items-start gap-2 rounded-ui-card border border-danger/25 bg-danger-subtle p-4 text-sm text-danger" role="alert">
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
  /** Optional heading for a named empty state. */
  title?: string;
  /** Supporting explanation; children remain supported for existing callers. */
  description?: string;
  /** Decorative illustration or icon; it is hidden from assistive technology. */
  icon?: ReactNode;
  /** Optional next step supplied by the owning screen. */
  action?: ReactNode;
  /** Legacy content slot retained for backwards compatibility. */
  children?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, icon, action, children, className = '' }: EmptyStateProps) {
  return (
    <section
      aria-labelledby={title ? 'empty-state-title' : undefined}
      className={`grid justify-items-center gap-2 rounded-ui-card border border-border-default bg-surface px-5 py-8 text-center ${className}`.trim()}
    >
      {icon && <span aria-hidden="true" className="mb-1 grid size-11 place-items-center rounded-ui-card bg-surface-muted text-text-secondary">{icon}</span>}
      {title && <h2 className="text-base font-bold text-text-primary">{title}</h2>}
      {description && <p className="max-w-prose text-sm leading-relaxed text-text-secondary">{description}</p>}
      {children && <div className="text-sm leading-relaxed text-text-secondary">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </section>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-ui-card border border-border-default bg-surface p-5 shadow-ui-card ${className}`.trim()}>{children}</section>;
}
