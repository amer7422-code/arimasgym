import type { ReactNode } from 'react';

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
};

export function PageHeader({ eyebrow, title, description, actions, meta }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{eyebrow}</p>}
        <h1 className="mt-2 text-2xl font-black text-slate-950">{title}</h1>
        {description && <p className="mt-2 text-sm text-slate-500">{description}</p>}
        {meta && <div className="mt-1 text-sm text-slate-500">{meta}</div>}
      </div>
      {(actions || meta) && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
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

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500" role="status" aria-live="polite">
      <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
      {label}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{children}</p>;
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`.trim()}>{children}</section>;
}
