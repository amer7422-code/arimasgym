import type { StatusBadgeProps } from './Controls';

// UI-KIT-01: the pill itself is the shared StatusBadge in Controls.tsx (UI-DS-02). This module only adds the fixed
// meaning of the statuses that recur across the club, so "active" is the same green and "frozen" the same blue on
// every screen. A screen says what a status means (a tone), never which colours to paint.
export { StatusBadge } from './Controls';

export type BadgeTone = NonNullable<StatusBadgeProps['tone']>;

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
  REJECTED: 'danger',
  FAILED: 'danger',
  ABSENT: 'danger',
  NO_SHOW: 'danger',
  OVERDUE: 'danger',
  BLOCKED: 'danger',
  FROZEN: 'info',
  UPCOMING: 'info',
  PAUSED: 'info',
  CONFIRMED: 'info',
  OPEN: 'info',
  ON_LEAVE: 'info',
  SUSPENDED: 'warning',
  DUE: 'warning',
  PENDING: 'warning',
  WAITING: 'warning',
  HELD: 'warning',
  EXPIRING: 'warning',
  PARTIAL: 'warning',
  CANCELLED: 'neutral',
  ARCHIVED: 'neutral',
  INACTIVE: 'neutral',
  DISABLED: 'neutral',
};

export function statusTone(status: string | null | undefined, fallback: BadgeTone = 'neutral'): BadgeTone {
  if (!status) return fallback;
  return COMMON_STATUS_TONES[status.toUpperCase()] ?? fallback;
}
