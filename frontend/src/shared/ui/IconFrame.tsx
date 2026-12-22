import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  APP_ICONS, appIconInk, appIconToneStyle, clubIconAccent, resolveAppIconName, secondaryGlyphColour,
  type AppIconName, type IconRole,
} from './AppIcon';

// UI-ICONS-03 (owner, 18 Dec): the one squircle tile for icons that stand on their own, as in the owner's reference
// image: KPI cards, alert and empty-state headers, menu tiles and counters. The tile colour, the soft gradient and
// the depth come from the registry and appIcon.css; this component only picks the drawing, the colour and the size.
// In the liquid glass style (with the colourful icons switch on) the tile takes its colour; elsewhere it is a calm
// grey tile, like the rest of the app in that style.
// UI-ICONS-07 (owner, 22 Dec): two surfaces. solid-surface (the default) is the gradient tile above, for main cards.
// white-surface is for secondary icons (tables, rows, small buttons): a white squircle with a light slate hairline,
// and the drawing in the colour of its job (SECONDARY_GLYPH_MAP[role] in AppIcon.tsx). The drawings always come from
// the registry; no icon package is added for this.

export type IconFrameSize = 'sm' | 'md' | 'lg';
export type IconFrameVariant = 'solid-surface' | 'white-surface';

type IconFrameProps = {
  /** A registry name (notes, notifications, complaints, suggestions, ratings, growth, checkins, subscriptions, any
   * section) or one of its aliases (bell, star, trendingUp...). An unknown name shows the neutral fallback tile. */
  name: AppIconName | string;
  /** A drawing to show when the name is not in the registry yet, instead of the fallback drawing. */
  icon?: LucideIcon;
  /** solid-surface (default): the gradient tile for main cards. white-surface: the white tile for secondary icons. */
  variant?: IconFrameVariant;
  /** The job of the icon on a white-surface tile (danger, money, time...). Left out, the registry colour is used. */
  role?: IconRole;
  /** sm 28px, md 40px (default), lg 56px. */
  size?: IconFrameSize;
  /** A small dark counter on the corner, like "+3" on the notifications tile. Hidden when 0 or empty. */
  count?: number | null;
  /** The same counter, under the name the design notes use. count wins when both are given. */
  badgeCount?: number | null;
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

export function IconFrame({
  name, icon, variant = 'solid-surface', role, size = 'md', count, badgeCount, clubId, className, title, 'aria-label': ariaLabel,
}: IconFrameProps) {
  const resolved = resolveAppIconName(name);
  const entry = APP_ICONS[resolved];
  const Icon = resolved === 'fallback' && icon ? icon : entry.icon;
  const accent = clubIconAccent(resolved, clubId);
  const badge = formatIconCount(count ?? badgeCount);
  const white = variant === 'white-surface';
  const a11y = ariaLabel ? { role: 'img' as const, 'aria-label': ariaLabel } : { 'aria-hidden': true as const };
  const mirror = entry.mirrorInRtl ? 'app-icon-mirror' : undefined;
  // A CSS custom property is not in CSSProperties; the cast only adds that one variable.
  const tileStyle: CSSProperties = white
    ? ({ '--icon-glyph': secondaryGlyphColour(resolved, role, accent) } as CSSProperties)
    : appIconToneStyle(resolved, accent);

  return (
    <span
      {...a11y}
      className={`icon-frame icon-frame-${size}${className ? ` ${className}` : ''}`}
      data-icon-frame={resolved}
      data-icon-surface={white ? 'white' : 'solid'}
      title={title}
    >
      <span
        className={white ? 'icon-frame-tile icon-frame-white' : 'icon-frame-tile app-icon-badge app-icon-toned'}
        data-app-icon={resolved}
        data-icon-role={white && role ? role : undefined}
        data-ink={white ? undefined : appIconInk(resolved, accent)}
        style={tileStyle}
      >
        <Icon aria-hidden="true" className={mirror} />
      </span>
      {badge && <span aria-hidden="true" className={`icon-frame-count tabular-nums${white ? ' icon-frame-count-white' : ''}`}>{badge}</span>}
    </span>
  );
}

export default IconFrame;
