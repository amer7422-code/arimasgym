import type { ReactNode } from 'react';

// UI-KIT-01: one status pill for every screen. A screen says what the status means (tone), never which colours
// to paint, so "active" is the same green and "frozen" the same blue wherever it appears.

export type BadgeTone = 'success' | 'danger' | 'warning' | 'info' | 'attention' | 'special' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
  attention: 'bg-orange-50 text-orange-800 ring-orange-200',
  special: 'bg-violet-50 text-violet-800 ring-violet-200',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
};

// The fixed meaning of the statuses that recur across the club: memberships, subscriptions, bookings, invoices,
// staff and messages. A screen with its own status names passes a tone directly instead.
const COMMON_STATUS_TONES: Record<string, BadgeTone> = {
  ACTIVE: 'success',
  APPROVED: 'success',
  COMPLETED: 'success',
  CONNECTED: 'success',
  PAID: 'success',
  PRESENT: 'success',
  SENT: 'success',
  CLOSED: 'success',
  EXPIRED: 'danger',
  CANCELLED: 'neutral',
  ARCHIVED: 'neutral',
  INACTIVE: 'neutral',
  DISABLED: 'neutral',
  REJECTED: 'danger',
  FAILED: 'danger',
  ABSENT: 'danger',
  NO_SHOW: 'danger',
  OVERDUE: 'danger',
  FROZEN: 'info',
  PAUSED: 'info',
  CONFIRMED: 'info',
  OPEN: 'info',
  PENDING: 'warning',
  WAITING: 'warning',
  HELD: 'warning',
  EXPIRING: 'warning',
  PARTIAL: 'attention',
  ON_LEAVE: 'special',
};

export function statusTone(status: string | null | undefined, fallback: BadgeTone = 'neutral'): BadgeTone {
  if (!status) return fallback;
  return COMMON_STATUS_TONES[status.toUpperCase()] ?? fallback;
}

type StatusBadgeProps = {
  /** What the status means. Leave it out and give status to use the shared meaning of a common status name. */
  tone?: BadgeTone;
  status?: string | null;
  size?: 'sm' | 'md';
  className?: string;
  title?: string;
  children: ReactNode;
};

export function StatusBadge({ tone, status, size = 'sm', className = '', title, children }: StatusBadgeProps) {
  const resolved = tone ?? statusTone(status);
  const sizing = size === 'md' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-xs';
  return (
    <span
      className={`status-badge inline-flex items-center whitespace-nowrap rounded-full font-bold ring-1 ring-inset ${sizing} ${TONE_CLASSES[resolved]} ${className}`.trim()}
      data-tone={resolved}
      title={title}
    >
      {children}
    </span>
  );
}
