import type { ReactNode } from 'react';
import {
  CalendarCheck,
  CreditCard,
  UserPlus,
  Wallet,
} from '../../shared/ui/solidGlyphs';

export type ShortcutId =
  'addMember' | 'newSubscription' | 'checkIn' | 'payment';

const SHORTCUTS: {
  id: ShortcutId;
  ar: string;
  en: string;
  icon: typeof UserPlus;
}[] = [
  { id: 'addMember', ar: 'إضافة عميل', en: 'Add a member', icon: UserPlus },
  {
    id: 'newSubscription',
    ar: 'اشتراك جديد',
    en: 'New subscription',
    icon: CreditCard,
  },
  {
    id: 'checkIn',
    ar: 'تسجيل حضور',
    en: 'Record a check-in',
    icon: CalendarCheck,
  },
  { id: 'payment', ar: 'تسجيل دفعة', en: 'Record a payment', icon: Wallet },
];

/**
 * DASH-LOOK-01: the four coloured buttons of the owner's picture. The dashboard passes only the ones the account may use
 * and the club shows (Settings > General > Customise the dashboard).
 */
export default function DashboardShortcuts({
  isArabic,
  shown,
  onChoose,
  dragHandle,
}: {
  isArabic: boolean;
  shown: readonly ShortcutId[];
  onChoose: (id: ShortcutId) => void;
  dragHandle?: ReactNode;
}) {
  return (
    <div className="dash-shortcuts">
      {SHORTCUTS.filter((item) => shown.includes(item.id)).map(
        ({ id, ar, en, icon: Icon }) => (
          <button
            className="dash-shortcut"
            data-shortcut={id}
            key={id}
            onClick={() => onChoose(id)}
            type="button"
          >
            <Icon aria-hidden="true" className="h-6 w-6 shrink-0" />
            <span>{isArabic ? ar : en}</span>
          </button>
        ),
      )}
      {dragHandle}
    </div>
  );
}
