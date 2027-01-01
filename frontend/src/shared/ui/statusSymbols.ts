import type { LucideIcon } from 'lucide-react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Ban,
  Banknote,
  Building2,
  CalendarClock,
  CheckCircle2,
  CircleSlash,
  Clock3,
  CreditCard,
  Handshake,
  Hourglass,
  Info,
  Lock,
  MapPin,
  MessageCircle,
  Moon,
  PauseCircle,
  Pencil,
  PhoneCall,
  Send,
  Smartphone,
  Snowflake,
  Sparkles,
  Ticket,
  TimerOff,
  TrendingUp,
  UserX,
  Wallet,
  XCircle,
} from './solidGlyphs';

// APPLE-04: Apple's guidance on colour: a state is never said by colour alone. Every state in the club has one drawing,
// the same on every screen. The drawings are the app's own solid ones, not Apple's SF Symbols, whose licence keeps them
// to apps on Apple's systems.

export type SymbolTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const STATUS_SYMBOLS: Record<string, LucideIcon> = {
  ACTIVE: CheckCircle2,
  FROZEN: Snowflake,
  SUSPENDED: PauseCircle,
  PAUSED: PauseCircle,
  UPCOMING: CalendarClock,
  SCHEDULED: CalendarClock,
  EXPIRED: TimerOff,
  CANCELLED: Ban,
  ARCHIVED: Archive,
  PAID: CheckCircle2,
  PARTIAL: Hourglass,
  DUE: Clock3,
  OVERDUE: AlertCircle,
  OPEN: CalendarClock,
  DONE: CheckCircle2,
  // TASKS-01: a task nobody started yet, and one somebody works on.
  TODO: Clock3,
  IN_PROGRESS: Hourglass,
  URGENT: AlertTriangle,
  // COMM-01: a commission on no payslip yet.
  WAITING: Clock3,
  // TARGETS-01: a sales target.
  REACHED: CheckCircle2,
  ON_TRACK: TrendingUp,
  BEHIND: Hourglass,
  MISSED: XCircle,
  // REVIEWS-01: a review that is being written, then sent to the employee, then read.
  DRAFT: Pencil,
  SHARED: Send,
  READ: CheckCircle2,
  // SHIFT-SWAP-01: a swap waits for the colleague, then for a manager; or the colleague said no.
  WAITING_COLLEAGUE: Hourglass,
  WAITING_MANAGER: Hourglass,
  DECLINED: CircleSlash,
  INACTIVE: PauseCircle,
  BLOCKED: Ban,
  PENDING: Hourglass,
  APPROVED: CheckCircle2,
  REJECTED: XCircle,
  CONFIRMED: CalendarClock,
  COMPLETED: CheckCircle2,
  NO_SHOW: UserX,
  PRESENT: CheckCircle2,
  ABSENT: UserX,
  NOT_IN_YET: Clock3,
  ON_LEAVE: Moon,
  NEW: Sparkles,
  CONTACTED: PhoneCall,
  TRIAL: Ticket,
  CONVERTED: Handshake,
  LOST: CircleSlash,
  // EXP-01: posted, then taken back by an opposite entry.
  REVERSED: CircleSlash,
  // ACC-02: an entry in the accounts, and a month nothing enters any more.
  POSTED: CheckCircle2,
  CLOSED: Lock,
};

const TONE_SYMBOLS: Record<SymbolTone, LucideIcon | null> = {
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
  info: Info,
  neutral: null,
};

/** The drawing of a state, or of its tone when the state has none of its own. A plain grey label has no drawing. */
export function statusSymbol(
  status: string | null | undefined,
  tone: SymbolTone = 'neutral',
): LucideIcon | null {
  return (status && STATUS_SYMBOLS[status.toUpperCase()]) || TONE_SYMBOLS[tone];
}

const PAYMENT_METHODS: Record<
  string,
  { ar: string; en: string; symbol: LucideIcon }
> = {
  CASH: { ar: 'نقدي', en: 'Cash', symbol: Banknote },
  CARD: { ar: 'بطاقة', en: 'Card', symbol: CreditCard },
  BANK_TRANSFER: { ar: 'تحويل بنكي', en: 'Bank transfer', symbol: Building2 },
  MOBILE_WALLET: { ar: 'محفظة إلكترونية', en: 'Mobile wallet', symbol: Smartphone },
};

/** How a payment was made, in words and as a drawing. A method the app does not know keeps the word it came with. */
export function paymentMethod(
  method: string,
  isArabic: boolean,
): { name: string; symbol: LucideIcon } {
  const known = PAYMENT_METHODS[method];
  return known
    ? { name: isArabic ? known.ar : known.en, symbol: known.symbol }
    : { name: method, symbol: Wallet };
}

const CONTACT_CHANNELS: Record<string, LucideIcon> = {
  CALL: PhoneCall,
  WHATSAPP: MessageCircle,
  VISIT: MapPin,
  OTHER: CalendarClock,
};

/** How a person is to be reached: by phone, on WhatsApp or by a visit. */
export function contactChannelSymbol(channel: string): LucideIcon {
  return CONTACT_CHANNELS[channel] ?? CalendarClock;
}
