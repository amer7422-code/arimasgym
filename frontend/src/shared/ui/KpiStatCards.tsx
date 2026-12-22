import type { CSSProperties, ReactNode } from 'react';
import {
  AlertTriangle, Award, BarChart3, Bell, ClipboardList, Heart, Inbox, Lightbulb, MessageSquare, Smile, Star, ThumbsUp,
  TrendingUp, type LucideIcon,
} from 'lucide-react';
import { CalendarCheck, Users, Wallet } from './solidGlyphs';
import { formatNumber } from '../formatters';
import './kpiStatCards.css';

// UI-KPI-01: one reusable row of KPI stat cards (clean SaaS look, Arabic right-to-left, 3/2/1 columns).
// A screen passes a list of cards as data. Icons and colours are chosen by name from the allowlists below, so a
// club's saved settings can switch an icon or colour safely without ever sending a raw drawing or CSS.

/** The icons a KPI card may use. A new key is added here, never passed in as a drawing. */
const KPI_ICONS = {
  clipboardList: ClipboardList,
  bell: Bell,
  alertTriangle: AlertTriangle,
  lightbulb: Lightbulb,
  star: Star,
  trendingUp: TrendingUp,
  messageSquare: MessageSquare,
  thumbsUp: ThumbsUp,
  smile: Smile,
  inbox: Inbox,
  award: Award,
  heart: Heart,
  users: Users,
  wallet: Wallet,
  calendarCheck: CalendarCheck,
  barChart: BarChart3,
} as const satisfies Record<string, LucideIcon>;

export type KpiIconKey = keyof typeof KPI_ICONS;

export const KPI_ICON_KEYS = Object.keys(KPI_ICONS) as KpiIconKey[];

/** Shown when a saved setting names an icon that is not (or is no longer) in the allowlist. */
export const KPI_FALLBACK_ICON: KpiIconKey = 'barChart';

export function isKpiIconKey(value: unknown): value is KpiIconKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(KPI_ICONS, value);
}

export function resolveKpiIcon(key: unknown): LucideIcon {
  return isKpiIconKey(key) ? KPI_ICONS[key] : KPI_ICONS[KPI_FALLBACK_ICON];
}

type KpiTone = { from: string; to: string; iconColor: string };

/** The colour styles a KPI icon tile may use: a top-to-bottom gradient and the colour of the drawing on it. */
const KPI_TONES = {
  indigo: { from: '#818CF8', to: '#6366F1', iconColor: '#FFFFFF' },
  amber: { from: '#FDE68A', to: '#F59E0B', iconColor: '#1E293B' },
  coral: { from: '#FB7185', to: '#EF4444', iconColor: '#FFFFFF' },
  sky: { from: '#38BDF8', to: '#06B6D4', iconColor: '#FFFFFF' },
  orange: { from: '#FB923C', to: '#F97316', iconColor: '#FFFFFF' },
  emerald: { from: '#34D399', to: '#10B981', iconColor: '#FFFFFF' },
  slate: { from: '#94A3B8', to: '#64748B', iconColor: '#FFFFFF' },
} as const satisfies Record<string, KpiTone>;

export type KpiToneKey = keyof typeof KPI_TONES;

export const KPI_TONE_KEYS = Object.keys(KPI_TONES) as KpiToneKey[];

export const KPI_FALLBACK_TONE: KpiToneKey = 'slate';

export function isKpiToneKey(value: unknown): value is KpiToneKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(KPI_TONES, value);
}

const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Only plain hex colours pass, so a saved value can never carry other CSS. */
export function isHexColour(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOUR.test(value);
}

export type KpiStatItem = {
  /** Stable id, used as the React key and for the Settings switch that shows or hides this card. */
  id: string;
  label: string;
  value: number | string;
  /** An icon from the allowlist. An unknown key shows the fallback icon. */
  iconKey: KpiIconKey | (string & {});
  /** A colour style from the allowlist. An unknown key shows the neutral slate style. */
  tone?: KpiToneKey | (string & {});
  /** Optional exact gradient; each end must be a hex colour, otherwise the tone is used. */
  gradient?: { from: string; to: string };
  /** Optional exact drawing colour (hex); otherwise the tone's. */
  iconColor?: string;
  /** Optional element under the label, such as <KpiRatingStars />. */
  extra?: ReactNode;
  /** false hides the card (the screen's Settings switch). Missing means shown. */
  visible?: boolean;
};

function resolveTone(item: KpiStatItem): KpiTone {
  const base = isKpiToneKey(item.tone) ? KPI_TONES[item.tone] : KPI_TONES[KPI_FALLBACK_TONE];
  const gradient = item.gradient && isHexColour(item.gradient.from) && isHexColour(item.gradient.to) ? item.gradient : null;
  return {
    from: gradient ? gradient.from : base.from,
    to: gradient ? gradient.to : base.to,
    iconColor: isHexColour(item.iconColor) ? item.iconColor : base.iconColor,
  };
}

type KpiStatCardProps = {
  item: KpiStatItem;
  locale?: string;
};

export function KpiStatCard({ item, locale = 'ar' }: KpiStatCardProps) {
  const Icon = resolveKpiIcon(item.iconKey);
  const tone = resolveTone(item);
  const tileStyle = {
    '--kpi-from': tone.from,
    '--kpi-to': tone.to,
    '--kpi-icon': tone.iconColor,
  } as CSSProperties;
  const value = typeof item.value === 'number' ? formatNumber(item.value, locale) : item.value;

  return (
    <article className="kpi-stat-card" data-kpi={item.id}>
      <span aria-hidden="true" className="kpi-stat-icon" style={tileStyle}>
        {/* The text-* class keeps the tile's own drawing colour: the liquid glass job colours (appIcon.css,
            UI-ICONS-02) only recolour icons without one, and would otherwise paint a bell amber on an amber tile. */}
        <Icon className="text-(--kpi-icon)" size={24} strokeWidth={2.1} />
      </span>
      <div className="kpi-stat-text">
        <p className="kpi-stat-value">{value}</p>
        <p className="kpi-stat-label">{item.label}</p>
        {item.extra && <div className="kpi-stat-extra">{item.extra}</div>}
      </div>
    </article>
  );
}

type KpiStatCardsProps = {
  items: readonly KpiStatItem[];
  /** Strict right-to-left by default, as the Arabic screens are. */
  dir?: 'rtl' | 'ltr';
  locale?: string;
  className?: string;
  'aria-label'?: string;
};

export function KpiStatCards({ items, dir = 'rtl', locale = 'ar', className, 'aria-label': ariaLabel }: KpiStatCardsProps) {
  const shown = items.filter((item) => item.visible !== false);
  if (!shown.length) return null;
  return (
    <section aria-label={ariaLabel} className={`kpi-stat-grid ${className ?? ''}`.trim()} dir={dir}>
      {shown.map((item) => <KpiStatCard item={item} key={item.id} locale={locale} />)}
    </section>
  );
}

type KpiRatingStarsProps = {
  /** Average rating; clamped to 0..max and rounded to the nearest whole star. */
  value: number;
  max?: number;
  label?: string;
};

/** The quiet five-star row under the "average rating" label. */
export function KpiRatingStars({ value, max = 5, label }: KpiRatingStarsProps) {
  const safe = Number.isFinite(value) ? Math.min(Math.max(value, 0), max) : 0;
  const filled = Math.round(safe);
  return (
    <span aria-label={label ?? `${safe} / ${max}`} className="kpi-rating-stars" role="img">
      {Array.from({ length: max }, (_, index) => (
        <Star aria-hidden="true" className={index < filled ? 'kpi-star-on text-amber-500' : 'kpi-star-off text-slate-300'} key={index} size={14} />
      ))}
    </span>
  );
}

export type FeedbackKpiValues = {
  total: number;
  unread: number;
  complaints: number;
  suggestions: number;
  ratings: number;
  /** Average of the ratings, 0..5; null when there are no ratings yet. */
  averageRating: number | null;
};

/** The six feedback cards the owner specified, in their order and colours. Screens pass the numbers in. */
export function feedbackKpiItems(values: FeedbackKpiValues, locale = 'ar'): KpiStatItem[] {
  const average = values.averageRating;
  const averageText = average === null ? '—' : formatNumber(average, locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  return [
    { id: 'feedback.total', label: 'إجمالي الملاحظات', value: values.total, iconKey: 'clipboardList', tone: 'indigo' },
    { id: 'feedback.unread', label: 'غير مقروءة', value: values.unread, iconKey: 'bell', tone: 'amber' },
    { id: 'feedback.complaints', label: 'الشكاوى', value: values.complaints, iconKey: 'alertTriangle', tone: 'coral' },
    { id: 'feedback.suggestions', label: 'الاقتراحات', value: values.suggestions, iconKey: 'lightbulb', tone: 'sky' },
    { id: 'feedback.ratings', label: 'التقييمات', value: values.ratings, iconKey: 'star', tone: 'orange' },
    {
      id: 'feedback.averageRating',
      label: 'متوسط التقييم',
      value: averageText,
      iconKey: 'trendingUp',
      tone: 'emerald',
      extra: <KpiRatingStars label={average === null ? 'لا توجد تقييمات بعد' : `متوسط التقييم ${averageText} من 5`} value={average ?? 0} />,
    },
  ];
}
