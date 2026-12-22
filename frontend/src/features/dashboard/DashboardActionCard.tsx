import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

type Props = {
  section: string;
  title: string;
  icon: ReactNode;
  onClick: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  description?: string;
  showArrow?: boolean;
};

/**
 * Shared dashboard card shell for service, booking and quick-action entries.
 * Future dashboard action cards should use this component to inherit the approved visual system.
 */
export default function DashboardActionCard({ section, title, icon, onClick, children, footer, description, showArrow = false }: Props) {
  const cardClass = 'group relative flex h-full min-h-40 w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 pt-6 text-start transition hover:border-slate-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500';

  return (
    <button className={cardClass} data-section={section} onClick={onClick} type="button">
      <span aria-hidden="true" className="dashboard-card-accent absolute inset-x-0 top-0 h-1" />
      <span className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <span className="dashboard-action-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700">{icon}</span>
          <span className="font-extrabold text-slate-950">{title}</span>
        </span>
        {showArrow && <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:-translate-x-1 rtl:rotate-0 ltr:rotate-180" />}
      </span>
      {children}
      {(footer || description) && (
        <span className="mt-auto block border-t border-slate-100 pt-3 text-xs leading-6 text-slate-500">
          {footer ?? description}
        </span>
      )}
    </button>
  );
}
