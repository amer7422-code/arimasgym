import type { CSSProperties } from 'react';
import {
  Activity, BadgeCheck, Banknote, BarChart3, Building2, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, CalendarRange,
  ClipboardList, Clock, ConciergeBell, CreditCard, Dumbbell, FileText, FileUp, FolderTree, Gift, Handshake, Hourglass, IdCard,
  LayoutDashboard, LayoutGrid, LayoutPanelTop, Library, MessageSquareText, Package, Palette, PanelsTopLeft, PlugZap, PlusCircle,
  QrCode, ReceiptText, RefreshCw, Repeat, ScrollText, Settings, ShieldCheck, ShoppingCart, SlidersHorizontal, Smartphone, Tags,
  UserCheck, UserPlus, UserRoundCheck, UserRoundPlus, Users, Wallet, type LucideIcon,
} from 'lucide-react';

// UI-ICONS-01: the one place that says which icon and which colour each section, page and setting uses.
// A screen asks for an icon by name; it never imports the drawing itself. The colour only shows in the
// "liquid glass" colour style while the person's "colourful section icons" switch is on (appIcon.css);
// in every other style the icon keeps the colour of the text around it, as before.

type AppIconEntry = {
  icon: LucideIcon;
  /** The section colour: a CSS colour or one of the existing --acc-* section variables. */
  tone: string;
  /** Arrows and other directional drawings that should face the other way in Arabic. */
  mirrorInRtl?: boolean;
};

const ENTRIES = {
  // Pages in the sidebar, the phone menu and the dashboard quick actions.
  home: { icon: LayoutDashboard, tone: 'var(--acc-home)' },
  members: { icon: Users, tone: 'var(--acc-members)' },
  memberCreate: { icon: UserPlus, tone: 'var(--acc-memberCreate)' },
  followUps: { icon: CalendarClock, tone: 'var(--acc-followUps)' },
  expiring: { icon: Hourglass, tone: 'var(--acc-expiring)' },
  subscriptions: { icon: ClipboardList, tone: 'var(--acc-subscriptions)' },
  leads: { icon: Handshake, tone: 'var(--acc-leads)' },
  import: { icon: FileUp, tone: 'var(--acc-import)' },
  plans: { icon: Tags, tone: 'var(--acc-plans)' },
  packageCreate: { icon: PlusCircle, tone: 'var(--acc-packageCreate)' },
  subscriptionSettings: { icon: SlidersHorizontal, tone: 'var(--acc-subscriptionSettings)' },
  products: { icon: Package, tone: 'var(--acc-products)' },
  categories: { icon: FolderTree, tone: 'var(--acc-categories)' },
  pos: { icon: ShoppingCart, tone: 'var(--acc-pos)' },
  orders: { icon: ReceiptText, tone: 'var(--acc-orders)' },
  whatsappTemplates: { icon: Library, tone: 'var(--acc-whatsappTemplates)' },
  whatsappAccounts: { icon: Smartphone, tone: 'var(--acc-whatsappAccounts)' },
  whatsappMessages: { icon: MessageSquareText, tone: '#b8607f' },
  whatsappConsents: { icon: UserCheck, tone: 'var(--acc-whatsappConsents)' },
  whatsappSettings: { icon: PlugZap, tone: 'var(--acc-whatsappSettings)' },
  cash: { icon: Wallet, tone: 'var(--acc-cash)' },
  invoices: { icon: FileText, tone: 'var(--acc-invoices)' },
  reports: { icon: BarChart3, tone: 'var(--acc-reports)' },
  staffUsers: { icon: UserRoundCheck, tone: '#4f6fa8' },
  staffCreate: { icon: UserRoundPlus, tone: '#5a7cc2' },
  staffAttendance: { icon: Clock, tone: '#2e869a' },
  shiftPlanner: { icon: CalendarDays, tone: '#3f7fc9' },
  shiftTemplates: { icon: CalendarRange, tone: '#5a6fc4' },
  shiftRotation: { icon: Repeat, tone: '#6d68bd' },
  staffLeaves: { icon: CalendarPlus, tone: '#3a9474' },
  payroll: { icon: Banknote, tone: '#4a8a4f' },
  staffReports: { icon: Activity, tone: '#a2782a' },
  trainerWorkspace: { icon: Dumbbell, tone: '#c0684c' },
  myAttendance: { icon: QrCode, tone: '#2f86a8' },
  audit: { icon: ScrollText, tone: 'var(--acc-audit)' },
  administration: { icon: Settings, tone: 'var(--acc-administration)' },
  roles: { icon: ShieldCheck, tone: 'var(--acc-roles)' },
  policies: { icon: BadgeCheck, tone: 'var(--acc-policies)' },
  services: { icon: ConciergeBell, tone: 'var(--acc-services)' },
  serviceBookings: { icon: CalendarCheck, tone: 'var(--acc-serviceBookings)' },

  // Settings groups and the settings that have no page of their own.
  settings: { icon: SlidersHorizontal, tone: '#64748b' },
  subscriptionsGroup: { icon: CreditCard, tone: 'var(--acc-subscriptions)' },
  branding: { icon: Palette, tone: '#c2577a' },
  branches: { icon: Building2, tone: '#5d7894' },
  liveSync: { icon: RefreshCw, tone: '#2f8fb0' },
  dashboardSettings: { icon: LayoutGrid, tone: 'var(--acc-home)' },
  staffScreens: { icon: LayoutPanelTop, tone: '#6b7fb0' },
  registration: { icon: IdCard, tone: '#24857c' },
  addMemberLayout: { icon: PanelsTopLeft, tone: '#2d9a8a' },
  inviteFriend: { icon: Gift, tone: '#c76b4a' },
} satisfies Record<string, AppIconEntry>;

export type AppIconName = keyof typeof ENTRIES;

export const APP_ICONS: Readonly<Record<AppIconName, AppIconEntry>> = ENTRIES;

export const APP_ICON_NAMES = Object.keys(ENTRIES) as AppIconName[];

export function isAppIconName(value: string): value is AppIconName {
  return Object.prototype.hasOwnProperty.call(ENTRIES, value);
}

/** The inline colour variable a tile needs so the liquid glass styles can paint it in its section colour. */
export function appIconToneStyle(name: AppIconName): CSSProperties {
  return { '--icon-tone': APP_ICONS[name].tone } as CSSProperties;
}

// UI-ICONS-02, the owner's rule for every icon, now and in future features (docs/UI-ICONS-02-icon-rules.md):
// a section or page icon is a badge (section-colour tile, white drawing); a standalone icon such as a card header
// is a tile (white tile, drawing in the colour of its job); an icon in a button, row or table is a glyph, with no
// tile, and appIcon.css colours it by its job. Pick the drawing for what the item does.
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
    <span {...a11y} className={`${wrapperClass} app-icon-toned${className ? ` ${className}` : ''}`} data-app-icon={name} style={appIconToneStyle(name)} title={title}>
      <Icon aria-hidden="true" className={`${iconClassName ?? ''}${mirror}`.trim() || undefined} size={size} />
    </span>
  );
}

export default AppIcon;
