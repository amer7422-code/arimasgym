import type { CSSProperties } from 'react';
import { LayoutPanelTop, PanelsTopLeft, RefreshCw, Repeat, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { contrastRatio, mix, normalizeHex } from '../clubIdentity';
import { SolidAlert, SolidBell, SolidBulb, SolidClipboard, SolidStar, SolidTicket, SolidTrend, SolidUserCheck, Banknote, Building2, CalendarCheck, CalendarDays, CreditCard, Gift, LayoutDashboard, Package, CircleDollarSign, ReceiptText, ShieldCheck, Smartphone, UserPlus, Users, Wallet, CalendarClock, CalendarPlus, FileText, IdCard, LayoutGrid, MessageSquareText, QrCode, Tags, UserCheck, UserRoundCheck, BadgeCheck, CalendarRange, ConciergeBell, Dumbbell, FileUp, FolderTree, Hourglass, Library, Palette, PlugZap, PlusCircle, ScrollText, Settings, Shapes, ShoppingCart, UserRoundPlus, Activity, Handshake, Snowflake, Timer, TimerOff, TrendingUp, Boxes, ClipboardList, Award, Briefcase, HeartPulse, CheckCircle2, Inbox, Target, HandCoin, BanknoteUp, Trophy, Headset, Podium, Medal, ClockPlus, MessageStar, Scale, BadgePercent, Copy, PlayCircle, Landmark, Treadmill, PieChart } from './solidGlyphs';

// UI-ICONS-01: the one place that says which icon and which colour each section, page and setting uses.
// A screen asks for an icon by name; it never imports the drawing itself. The colour only shows in the
// "liquid glass" colour style while the person's "colourful section icons" switch is on (appIcon.css);
// in every other style the icon keeps the colour of the text around it, as before.
// UI-ICONS-03 (owner, 18 Dec): the eight reference concepts (notes, notifications, complaints, suggestions,
// ratings, growth, check-ins, subscriptions) use the solid drawings in solidGlyphs.tsx, and IconFrame.tsx draws
// any entry as a soft squircle tile with an optional count.

type AppIconEntry = {
  icon: LucideIcon;
  /** The section colour: a CSS colour or one of the existing --acc-* section variables. */
  tone: string;
  /** Arrows and other directional drawings that should face the other way in Arabic. */
  mirrorInRtl?: boolean;
  /** dark: the drawing is dark brown on this tile instead of white, for warm amber and yellow tiles where white
   * would be hard to read. Left out, a hex tone picks the colour that reads better (inkForTone). */
  ink?: 'dark' | 'light';
};

const ENTRIES = {
  // Pages in the sidebar, the phone menu and the dashboard quick actions.
  home: { icon: LayoutDashboard, tone: 'var(--acc-home)' },
  members: { icon: Users, tone: 'var(--acc-members)' },
  memberCreate: { icon: UserPlus, tone: 'var(--acc-memberCreate)' },
  followUps: { icon: CalendarClock, tone: 'var(--acc-followUps)' },
  expiring: { icon: Hourglass, tone: 'var(--acc-expiring)' },
  subscriptions: { icon: SolidTicket, tone: '#796ac7' },
  // DASH-LOOK-01: the dashboard cards that open the subscription register already filtered.
  endedSubscriptions: { icon: TimerOff, tone: '#bf5257' },
  frozenSubscriptions: { icon: Snowflake, tone: '#1886a9' },
  leads: { icon: Handshake, tone: 'var(--acc-leads)' },
  import: { icon: FileUp, tone: 'var(--acc-import)' },
  plans: { icon: Tags, tone: 'var(--acc-plans)' },
  packageCreate: { icon: PlusCircle, tone: 'var(--acc-packageCreate)' },
  subscriptionSettings: { icon: SlidersHorizontal, tone: 'var(--acc-subscriptionSettings)' },
  products: { icon: Package, tone: 'var(--acc-products)' },
  categories: { icon: FolderTree, tone: 'var(--acc-categories)' },
  pos: { icon: ShoppingCart, tone: 'var(--acc-pos)' },
  orders: { icon: ReceiptText, tone: 'var(--acc-orders)' },
  // INV-01: stock, purchases, suppliers and goods between branches.
  inventory: { icon: Boxes, tone: '#9e7115' },
  whatsappTemplates: { icon: Library, tone: 'var(--acc-whatsappTemplates)' },
  whatsappAccounts: { icon: Smartphone, tone: 'var(--acc-whatsappAccounts)' },
  whatsappMessages: { icon: MessageSquareText, tone: '#ba5279' },
  // WA-010: what members and leads write to the club.
  whatsappInbox: { icon: Inbox, tone: '#398f43' },
  whatsappConsents: { icon: UserCheck, tone: 'var(--acc-whatsappConsents)' },
  whatsappSettings: { icon: PlugZap, tone: 'var(--acc-whatsappSettings)' },
  cash: { icon: Wallet, tone: 'var(--acc-cash)' },
  invoices: { icon: FileText, tone: 'var(--acc-invoices)' },
  // EXP-01: the expenses page and its settings.
  expenses: { icon: CircleDollarSign, tone: '#bc592d' },
  // ACC-02: the accounts, their statements and their settings.
  accounting: { icon: Scale, tone: '#1a8c83' },
  // FIN-PAGES-01: the bank's statement beside the books, what the club owns, and what each month may cost.
  bank: { icon: Landmark, tone: '#367cca' },
  assets: { icon: Treadmill, tone: '#796ac7' },
  budgets: { icon: PieChart, tone: '#a46d14' },
  // SMALL-01: coupons, members entered twice, and the how-to library.
  offers: { icon: BadgePercent, tone: '#bd5833' },
  duplicates: { icon: Copy, tone: '#5575cd' },
  guides: { icon: PlayCircle, tone: '#1886a9' },
  reports: { icon: SolidClipboard, tone: '#6c6ecb' },
  staffUsers: { icon: UserRoundCheck, tone: '#4978cc' },
  staffCreate: { icon: UserRoundPlus, tone: '#4e77cd' },
  // TASKS-01: the team's tasks.
  tasks: { icon: CheckCircle2, tone: '#a95a96' },
  staffAttendance: { icon: SolidUserCheck, tone: '#1a8c85' },
  shiftPlanner: { icon: CalendarDays, tone: '#367cca' },
  shiftTemplates: { icon: CalendarRange, tone: '#5d73cc' },
  shiftRotation: { icon: Repeat, tone: '#726cc9' },
  staffLeaves: { icon: CalendarPlus, tone: '#1a8f6b' },
  // SHIFT-SWAP-01: shift swaps and time permits.
  shiftRequests: { icon: Timer, tone: '#bd5833' },
  // REVIEWS-01: monthly reviews of the team.
  reviews: { icon: MessageStar, tone: '#9160b9' },
  // POINTS-01: points and badges of the staff.
  staffPoints: { icon: Medal, tone: '#bb5174' },
  payroll: { icon: Banknote, tone: '#398f43' },
  // COMM-01: commissions on collected money.
  commissions: { icon: HandCoin, tone: '#9e7115' },
  // ADV-01: part of the salary paid before its day.
  advances: { icon: BanknoteUp, tone: '#b5557f' },
  // FOLLOW-UP-01: every call, message and visit, with the steps and the reports.
  calls: { icon: Headset, tone: '#1c8996' },
  // SALES-TEAM-01: each seller's month, and where they stand.
  salesTeam: { icon: Podium, tone: '#796ac7' },
  // TRN-TARGETS-01: trainers' monthly targets.
  trainerTargets: { icon: Trophy, tone: '#a46d14' },
  // PAY-EXTRAS-01: time beyond the shift, and what is added to the salary.
  payExtras: { icon: ClockPlus, tone: '#995eb2' },
  // TARGETS-01: monthly sales targets.
  targets: { icon: Target, tone: '#5e8a21' },
  staffReports: { icon: Activity, tone: '#9e7115' },
  // HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements.
  people: { icon: Briefcase, tone: '#5d73cc' },
  // FIT-PLANS-01: workout and meal plans.
  fitness: { icon: HeartPulse, tone: '#bd5167' },
  trainerWorkspace: { icon: Dumbbell, tone: '#be5836' },
  myAttendance: { icon: QrCode, tone: '#1886ac' },
  audit: { icon: ScrollText, tone: 'var(--acc-audit)' },
  administration: { icon: Settings, tone: 'var(--acc-administration)' },
  roles: { icon: ShieldCheck, tone: 'var(--acc-roles)' },
  policies: { icon: BadgeCheck, tone: 'var(--acc-policies)' },
  services: { icon: ConciergeBell, tone: 'var(--acc-services)' },
  serviceBookings: { icon: CalendarCheck, tone: 'var(--acc-serviceBookings)' },
  // APPROVALS-01: the approvals center.
  approvals: { icon: BadgeCheck, tone: 'var(--acc-approvals)' },

  // Settings groups and the settings that have no page of their own.
  settings: { icon: SlidersHorizontal, tone: '#6b7c93' },
  // SMALL-01: Settings → Finance → Payment methods.
  paymentMethods: { icon: CreditCard, tone: '#398f43' },
  subscriptionsGroup: { icon: CreditCard, tone: '#796ac7' },
  branding: { icon: Palette, tone: '#bb5174' },
  branches: { icon: Building2, tone: '#627d99' },
  liveSync: { icon: RefreshCw, tone: '#1886a9' },
  dashboardSettings: { icon: LayoutGrid, tone: 'var(--acc-home)' },
  staffScreens: { icon: LayoutPanelTop, tone: '#5575cd' },
  registration: { icon: IdCard, tone: '#1a8c83' },
  addMemberLayout: { icon: PanelsTopLeft, tone: '#1a8d7e' },
  inviteFriend: { icon: Gift, tone: '#bd5833' },
  // SUB-FREEZE-01: Subscription settings → Freezing.
  freezeSettings: { icon: Snowflake, tone: '#1886a9' },
  // SUB-TRANSFER-01: Subscription settings → Transfers between members.
  transferSettings: { icon: Handshake, tone: '#1a8c83' },
  // SUB-CHANGE-01: Subscription settings → Upgrade and change between packages.
  changeSettings: { icon: TrendingUp, tone: '#1a8c83' },
  // SUB-CANCEL-01: Subscription settings → Refunds and cancellations.
  cancelSettings: { icon: ReceiptText, tone: '#bf5257' },
  // SUB-RENEW-01: Subscription settings → Renewals and returning customers.
  renewSettings: { icon: CalendarClock, tone: '#796ac7' },
  // SUB-INST-01: Subscription settings → Instalments and debt.
  instalmentSettings: { icon: CalendarRange, tone: '#398f43' },
  // SUB-START-01: Subscription settings → Start and first attendance.
  startSettings: { icon: CalendarCheck, tone: '#5575cd' },
  // SUB-PLANS-01: Subscription settings → Package policy.
  planPolicySettings: { icon: Boxes, tone: '#5575cd' },
  reasonSettings: { icon: ClipboardList, tone: '#b5557f' },
  invitePolicySettings: { icon: UserRoundPlus, tone: '#a95a96' },
  // SUB-POINTS-01: Subscription settings → Rewards and points, and the points card on the member's file.
  pointsSettings: { icon: Award, tone: '#bc592d' },

  // UI-ICONS-03: the eight reference concepts from the owner's image, for KPI cards, alerts, menus and badges.
  // Colours are checked so the drawing keeps at least 3:1 contrast with the middle of its tile (WCAG 1.4.11).
  notes: { icon: SolidClipboard, tone: '#6c6ecb' },
  notifications: { icon: SolidBell, tone: '#a46d14' },
  complaints: { icon: SolidAlert, tone: '#bf5257' },
  suggestions: { icon: SolidBulb, tone: '#3f7acb' },
  ratings: { icon: SolidStar, tone: '#bc592d' },
  growth: { icon: SolidTrend, tone: '#20914f' },
  checkins: { icon: SolidUserCheck, tone: '#1a8c85' },
  // The safe fallback for a name the registry does not know yet: a neutral grey tile.
  fallback: { icon: Shapes, tone: '#6b7c93' },
} satisfies Record<string, AppIconEntry>;

export type AppIconName = keyof typeof ENTRIES;

export const APP_ICONS: Readonly<Record<AppIconName, AppIconEntry>> = ENTRIES;

export const APP_ICON_NAMES = Object.keys(ENTRIES) as AppIconName[];

export function isAppIconName(value: string): value is AppIconName {
  return Object.prototype.hasOwnProperty.call(ENTRIES, value);
}

/** Other words for the same concepts, so a screen (the KPI cards, a menu) can ask by the name it already uses. */
export const APP_ICON_ALIASES: Readonly<Record<string, AppIconName>> = {
  clipboardList: 'notes',
  clipboard: 'notes',
  bell: 'notifications',
  alertTriangle: 'complaints',
  triangleAlert: 'complaints',
  warning: 'complaints',
  lightbulb: 'suggestions',
  ideas: 'suggestions',
  star: 'ratings',
  favorites: 'ratings',
  trendingUp: 'growth',
  trend: 'growth',
  average: 'growth',
  userCheck: 'checkins',
  attendance: 'checkins',
  ticket: 'subscriptions',
};

/** The registry name for a name or an alias; the fallback tile for anything unknown, so a screen never breaks. */
export function resolveAppIconName(value: string | null | undefined): AppIconName {
  if (!value) return 'fallback';
  if (isAppIconName(value)) return value;
  return APP_ICON_ALIASES[value] ?? 'fallback';
}

/** The inline colour variable a tile needs so the liquid glass styles can paint it in its section colour. */
export function appIconToneStyle(name: AppIconName, toneOverride?: string | null): CSSProperties {
  return { '--icon-tone': toneOverride ?? APP_ICONS[name].tone } as CSSProperties;
}

/** The drawing colour that reads on a tile of this colour: white, or dark brown on warm light tiles. The tile is a
 * gradient, so the check uses its middle (the tone with 16% white), where the drawing sits. */
export const DARK_INK = '#3b2f0b';
export function inkForTone(tone: string): 'dark' | 'light' {
  const hex = normalizeHex(tone);
  if (!hex) return 'light';
  const middle = mix(hex, '#ffffff', 0.16);
  const onWhite = contrastRatio(middle, '#ffffff');
  return onWhite >= 3 || onWhite >= contrastRatio(middle, DARK_INK) ? 'light' : 'dark';
}

export function appIconInk(name: AppIconName, toneOverride?: string | null): 'dark' | 'light' {
  if (toneOverride) return inkForTone(toneOverride);
  const entry: AppIconEntry = APP_ICONS[name];
  return entry.ink ?? inkForTone(entry.tone);
}

// UI-ICONS-03: a club may give some concepts its own colour. Only the names below can be recoloured, and only with a
// plain hex colour, so a club setting can never change what an icon means or slip anything else into the page.
export const CLUB_RECOLOURABLE_ICONS: ReadonlySet<AppIconName> = new Set<AppIconName>([
  'notes', 'notifications', 'complaints', 'suggestions', 'ratings', 'growth', 'checkins', 'subscriptions', 'home', 'members',
]);
const clubAccents = new Map<string, Partial<Record<AppIconName, string>>>();

/** Sets a club's own icon colours. Names outside the allowlist and anything that is not a hex colour are dropped. */
export function setClubIconAccents(clubId: string, accents: Readonly<Record<string, string>> | null): void {
  if (!accents) {
    clubAccents.delete(clubId);
    return;
  }
  const kept: Partial<Record<AppIconName, string>> = {};
  for (const [name, colour] of Object.entries(accents)) {
    const hex = normalizeHex(colour);
    if (hex && isAppIconName(name) && CLUB_RECOLOURABLE_ICONS.has(name)) kept[name] = hex;
  }
  clubAccents.set(clubId, kept);
}

/** A club's own colour for this icon, or null when the club has none (the registry colour applies). */
export function clubIconAccent(name: AppIconName, clubId: string | null | undefined): string | null {
  if (!clubId || !CLUB_RECOLOURABLE_ICONS.has(name)) return null;
  return clubAccents.get(clubId)?.[name] ?? null;
}

// UI-ICONS-07 (owner, 22 Dec): the jobs an icon can do, and the drawing colour for each job on a white tile. The same
// colours as the job rules in appIcon.css (--fn-*); each keeps at least 3:1 contrast on white (WCAG 1.4.11).
export type IconRole =
  | 'danger' | 'warning' | 'success' | 'money' | 'info' | 'star' | 'records' | 'people' | 'time' | 'message' | 'security' | 'neutral';

export const SECONDARY_GLYPH_MAP: Readonly<Record<IconRole, string>> = {
  danger: '#bf5449',
  warning: '#a76b15',
  success: '#19905f',
  money: '#198d80',
  info: '#1883b8',
  star: '#bb5b26',
  records: '#746bc9',
  people: '#198d7c',
  time: '#4679cc',
  message: '#b9527b',
  security: '#637c9e',
  neutral: '#6d7b91',
};

export const ICON_ROLES = Object.keys(SECONDARY_GLYPH_MAP) as IconRole[];

export function isIconRole(value: string): value is IconRole {
  return Object.prototype.hasOwnProperty.call(SECONDARY_GLYPH_MAP, value);
}

/** The drawing colour on a white tile: the club's own colour for this concept when it reads on white, then the
 * colour of the icon's job, then the registry colour. */
export function secondaryGlyphColour(name: AppIconName, role?: IconRole | null, clubAccent?: string | null): string {
  const accent = clubAccent ? normalizeHex(clubAccent) : null;
  if (accent && contrastRatio(accent, '#ffffff') >= 3) return accent;
  if (role) return SECONDARY_GLYPH_MAP[role];
  return APP_ICONS[name].tone;
}

// UI-ICONS-02, the owner's rule for every icon, now and in future features (docs/UI-ICONS-02-icon-rules.md):
// a section or page icon is a badge (section-colour tile, white drawing); a standalone icon such as a card header
// is a tile (white tile, drawing in the colour of its job). UI-ICONS-07 (owner, 22 Dec): a secondary icon (tables,
// rows, small icon buttons) sits on a white squircle with a light hairline, the drawing in the colour of its job
// (IconFrame variant="white-surface", or the .icon-button rule in appIcon.css); where space is tight it stays a
// glyph with no tile, and appIcon.css colours it by its job. Pick the drawing for what the item does.
export type AppIconVariant = 'glyph' | 'badge' | 'tile' | 'duotone';

type AppIconProps = {
  name: AppIconName;
  /** glyph: the drawing alone, in the text colour. badge: the drawing inside a rounded tile that turns into a
   * section-colour tile with a white drawing in the liquid glass style. tile: a standalone icon on a white tile,
   * the drawing in its section colour, in the liquid glass style. duotone: the drawing alone, tinted with the
   * section colour in the liquid glass style, for small places where a tile would be too heavy. */
  variant?: AppIconVariant;
  /** Classes for the outer element: the tile of a badge or duotone, or the drawing of a glyph. */
  className?: string;
  /** Classes for the drawing inside a badge or duotone. */
  iconClassName?: string;
  size?: number | string;
  /** When set, the icon is announced with this name; otherwise it is decorative and hidden from screen readers. */
  'aria-label'?: string;
  title?: string;
};

export function AppIcon({ name, variant = 'glyph', className, iconClassName, size, title, 'aria-label': ariaLabel }: AppIconProps) {
  const entry = APP_ICONS[name];
  const Icon = entry.icon;
  const mirror = entry.mirrorInRtl ? ' app-icon-mirror' : '';
  const a11y = ariaLabel ? { role: 'img' as const, 'aria-label': ariaLabel } : { 'aria-hidden': true as const };

  if (variant === 'glyph') {
    return <Icon {...a11y} className={`${className ?? ''}${mirror}`.trim() || undefined} size={size} />;
  }

  const wrapperClass = variant === 'badge' ? 'app-icon-badge' : variant === 'tile' ? 'app-icon-tile' : 'app-icon-duotone';
  return (
    <span
      {...a11y}
      className={`${wrapperClass} app-icon-toned${className ? ` ${className}` : ''}`}
      data-app-icon={name}
      data-ink={variant === 'badge' ? appIconInk(name) : undefined}
      style={appIconToneStyle(name)}
      title={title}
    >
      <Icon aria-hidden="true" className={`${iconClassName ?? ''}${mirror}`.trim() || undefined} size={size} />
    </span>
  );
}

export default AppIcon;
