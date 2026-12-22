import type { LucideIcon } from 'lucide-react';
import { APP_ICONS, appIconInk, appIconToneStyle, clubIconAccent, resolveAppIconName, type AppIconName } from './AppIcon';

// UI-ICONS-03 (owner, 18 Dec): the one squircle tile for icons that stand on their own, as in the owner's reference
// image: KPI cards, alert and empty-state headers, menu tiles and counters. The tile colour, the soft gradient and
// the depth come from the registry and appIcon.css; this component only picks the drawing, the colour and the size.
// In the liquid glass style (with the colourful icons switch on) the tile takes its colour; elsewhere it is a calm
// grey tile, like the rest of the app in that style.

export type IconFrameSize = 'sm' | 'md' | 'lg';

type IconFrameProps = {
  /** A registry name (notes, notifications, complaints, suggestions, ratings, growth, checkins, subscriptions, any
   * section) or one of its aliases (bell, star, trendingUp...). An unknown name shows the neutral fallback tile. */
  name: AppIconName | string;
  /** A drawing to show when the name is not in the registry yet, instead of the fallback drawing. */
  icon?: LucideIcon;
  /** sm 28px, md 40px (default), lg 56px. */
  size?: IconFrameSize;
  /** A small dark counter on the corner, like "+3" on the notifications tile. Hidden when 0 or empty. */
  count?: number | null;
  /** The club whose own icon colours apply, when it has set any (only allowlisted concepts can change). */
  clubId?: string | null;
  className?: string;
  /** When set, the tile is announced with this name (include the count in it); otherwise it is decorative. */
  'aria-label'?: string;
  title?: string;
};

export function formatIconCount(count: number | null | undefined): string | null {
  if (count === null || count === undefined || !Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? '99+' : `+${Math.floor(count)}`;
}

export function IconFrame({ name, icon, size = 'md', count, clubId, className, title, 'aria-label': ariaLabel }: IconFrameProps) {
  const resolved = resolveAppIconName(name);
  const entry = APP_ICONS[resolved];
  const Icon = resolved === 'fallback' && icon ? icon : entry.icon;
  const accent = clubIconAccent(resolved, clubId);
  const badge = formatIconCount(count);
  const a11y = ariaLabel ? { role: 'img' as const, 'aria-label': ariaLabel } : { 'aria-hidden': true as const };
  const mirror = entry.mirrorInRtl ? 'app-icon-mirror' : undefined;

  return (
    <span {...a11y} className={`icon-frame icon-frame-${size}${className ? ` ${className}` : ''}`} data-icon-frame={resolved} title={title}>
      <span className="icon-frame-tile app-icon-badge app-icon-toned" data-app-icon={resolved} data-ink={appIconInk(resolved, accent)} style={appIconToneStyle(resolved, accent)}>
        <Icon aria-hidden="true" className={mirror} />
      </span>
      {badge && <span aria-hidden="true" className="icon-frame-count tabular-nums">{badge}</span>}
    </span>
  );
}

export default IconFrame;
