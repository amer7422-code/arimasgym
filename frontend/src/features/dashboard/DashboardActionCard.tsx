import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

/** A short fact under a card's number. The colour never says it alone: the words do. */
export type CardChip = {
  label: string;
  tone: 'good' | 'info' | 'bad' | 'warn' | 'plain';
};

type Props = {
  section: string;
  title: string;
  icon: ReactNode;
  onClick: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  description?: string;
  showArrow?: boolean;
  /** DASH-LOOK-01: the card's number, already formatted, and its chips. */
  value?: string;
  chips?: CardChip[];
};

/**
 * Shared dashboard card shell for service, booking and quick-action entries.
 * Future dashboard action cards should use this component to inherit the approved visual system.
 * DASH-LOOK-01: the card of the owner's picture, with a coloured line, the icon tile beside the words, a large number and
 * chips. The words wrap, so nothing is cut off on a narrow card. Its styles are in dashboardLook.css.
 */
export default function DashboardActionCard({
  section,
  title,
  icon,
  onClick,
  children,
  footer,
  description,
  showArrow = false,
  value,
  chips = [],
}: Props) {
  const cardClass =
    'dash-card group relative flex h-full min-h-40 w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 pt-6 text-start transition hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500';

  return (
    <button
      className={cardClass}
      data-section={section}
      onClick={onClick}
      type="button"
    >
      <span
        aria-hidden="true"
        className="dashboard-card-accent absolute top-0"
      />
      <span className="dash-card-body">
        <span className="dashboard-action-icon grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700">
          {icon}
        </span>
        <span className="block min-w-0 flex-1">
          <span className="block font-extrabold text-slate-950">{title}</span>
          {value !== undefined && (
            <span className="mt-1 block text-3xl font-black tabular-nums text-slate-950">
              <bdi>{value}</bdi>
            </span>
          )}
          {chips.length > 0 && (
            <span className="mt-2 flex flex-wrap gap-1.5">
              {chips.map((chip) => (
                <span
                  className="dash-chip"
                  data-tone={chip.tone}
                  key={chip.label}
                >
                  {chip.label}
                </span>
              ))}
            </span>
          )}
          {children}
          {description && !footer && (
            <span className="mt-1.5 block text-xs leading-6 text-slate-500">
              {description}
            </span>
          )}
        </span>
        {showArrow && (
          <ArrowLeft
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:-translate-x-1 rtl:rotate-0 ltr:rotate-180"
          />
        )}
      </span>
      {footer && (
        <span className="mt-auto block border-t border-slate-100 pt-3 text-xs leading-6 text-slate-500">
          {footer}
        </span>
      )}
    </button>
  );
}
