import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { Dumbbell } from 'lucide-react';
import { contrastRatio, mix } from '../clubIdentity';
import {
  APP_ICONS, APP_ICON_ALIASES, AppIcon, CLUB_RECOLOURABLE_ICONS, DARK_INK, clubIconAccent, inkForTone, isAppIconName,
  resolveAppIconName, setClubIconAccents, type AppIconName,
} from './AppIcon';
import IconFrame, { formatIconCount } from './IconFrame';
import { SOLID_GLYPHS } from './solidGlyphs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const containers: HTMLElement[] = [];
afterEach(() => {
  containers.splice(0).forEach((element) => element.remove());
  setClubIconAccents('club-test', null);
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return container;
}

// The eight tiles of the owner's reference image (UI-ICONS-03) and the solid drawing each one uses.
const REFERENCE: ReadonlyArray<[AppIconName, keyof typeof SOLID_GLYPHS]> = [
  ['notes', 'clipboard'],
  ['notifications', 'bell'],
  ['complaints', 'alert'],
  ['suggestions', 'bulb'],
  ['ratings', 'star'],
  ['growth', 'trend'],
  ['checkins', 'user-check'],
  ['subscriptions', 'ticket'],
];

describe('UI-ICONS-03 reference concepts', () => {
  it('draws each reference concept with its solid drawing', () => {
    for (const [name, glyph] of REFERENCE) expect(APP_ICONS[name].icon, name).toBe(SOLID_GLYPHS[glyph]);
  });

  it('keeps the drawing readable on the middle of every reference tile (3:1 or better)', () => {
    for (const [name] of REFERENCE) {
      const middle = mix(APP_ICONS[name].tone, '#ffffff', 0.16);
      const ink = APP_ICONS[name].ink === 'dark' ? DARK_INK : '#ffffff';
      expect(contrastRatio(middle, ink), name).toBeGreaterThanOrEqual(3);
    }
  });

  it('puts a dark drawing on warm amber and yellow tiles and a white one on saturated tiles', () => {
    expect(inkForTone('#f5a524')).toBe('dark');
    expect(inkForTone('#ffd45c')).toBe('dark');
    expect(inkForTone('#5546d8')).toBe('light');
    expect(inkForTone('#e23a4d')).toBe('light');
    expect(inkForTone('var(--acc-home)')).toBe('light');
  });

  it('resolves the names the KPI cards use, and anything unknown to the safe fallback', () => {
    expect(resolveAppIconName('clipboardList')).toBe('notes');
    expect(resolveAppIconName('bell')).toBe('notifications');
    expect(resolveAppIconName('alertTriangle')).toBe('complaints');
    expect(resolveAppIconName('lightbulb')).toBe('suggestions');
    expect(resolveAppIconName('star')).toBe('ratings');
    expect(resolveAppIconName('trendingUp')).toBe('growth');
    expect(resolveAppIconName('members')).toBe('members');
    expect(resolveAppIconName('no-such-icon')).toBe('fallback');
    expect(resolveAppIconName(undefined)).toBe('fallback');
    for (const target of Object.values(APP_ICON_ALIASES)) expect(isAppIconName(target), target).toBe(true);
  });

  it('marks the solid drawings so the outline weight rule leaves them alone', async () => {
    const container = await render(<AppIcon name="ratings" className="h-5 w-5" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('class')).toContain('lucide');
    expect(svg.getAttribute('class')).toContain('app-solid-glyph');
    expect(svg.getAttribute('class')).toContain('lucide-solid-star');
    expect(svg.getAttribute('class')).toContain('h-5 w-5');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('stroke-width')).toBeNull();
  });
});

describe('UI-ICONS-03 IconFrame', () => {
  it('renders a decorative squircle tile in the asked size with the registry colour', async () => {
    const container = await render(<IconFrame name="growth" size="lg" />);
    const frame = container.querySelector('.icon-frame')!;
    expect(frame.className).toBe('icon-frame icon-frame-lg');
    expect(frame.getAttribute('aria-hidden')).toBe('true');
    const tile = frame.querySelector('.icon-frame-tile') as HTMLElement;
    expect(tile.classList.contains('app-icon-badge')).toBe(true);
    expect(tile.getAttribute('data-app-icon')).toBe('growth');
    expect(tile.getAttribute('data-ink')).toBe('light');
    expect(tile.style.getPropertyValue('--icon-tone')).toBe(APP_ICONS.growth.tone);
    expect(frame.querySelector('.icon-frame-count')).toBeNull();
  });

  // UI-ICONS-12: every tile colour has the same lightness now, so the notifications tile takes a white drawing too.
  it('shows the counter with even digits and a white drawing on the notifications tile', async () => {
    const container = await render(<IconFrame aria-label="Notifications: 3 unread" count={3} name="notifications" />);
    const frame = container.querySelector('.icon-frame')!;
    expect(frame.getAttribute('role')).toBe('img');
    expect(frame.getAttribute('aria-label')).toBe('Notifications: 3 unread');
    const counter = frame.querySelector('.icon-frame-count')!;
    expect(counter.textContent).toBe('+3');
    expect(counter.classList.contains('tabular-nums')).toBe(true);
    expect(counter.getAttribute('aria-hidden')).toBe('true');
    expect(frame.querySelector('.icon-frame-tile')!.getAttribute('data-ink')).toBe('light');
  });

  it('caps the counter and hides it when there is nothing to count', () => {
    expect(formatIconCount(0)).toBeNull();
    expect(formatIconCount(null)).toBeNull();
    expect(formatIconCount(Number.NaN)).toBeNull();
    expect(formatIconCount(7)).toBe('+7');
    expect(formatIconCount(250)).toBe('99+');
  });

  it('falls back to a neutral tile, or to the given drawing, for a name the registry does not know', async () => {
    const plain = await render(<IconFrame name="not-in-registry" />);
    expect(plain.querySelector('.icon-frame-tile')!.getAttribute('data-app-icon')).toBe('fallback');
    expect(plain.querySelector('svg')).not.toBeNull();
    const own = await render(<IconFrame icon={Dumbbell} name="not-in-registry" />);
    expect(own.querySelector('svg')!.getAttribute('class')).toContain('lucide-dumbbell');
  });

  it('uses a club colour only for allowlisted concepts and only when it is a real colour', async () => {
    setClubIconAccents('club-test', { ratings: '#FFD45C', roles: '#123456', growth: 'url(javascript:alert(1))' });
    expect(CLUB_RECOLOURABLE_ICONS.has('ratings')).toBe(true);
    expect(clubIconAccent('ratings', 'club-test')).toBe('#ffd45c');
    expect(clubIconAccent('roles', 'club-test')).toBeNull();
    expect(clubIconAccent('growth', 'club-test')).toBeNull();
    expect(clubIconAccent('ratings', 'another-club')).toBeNull();

    const container = await render(<IconFrame clubId="club-test" name="ratings" />);
    const tile = container.querySelector('.icon-frame-tile') as HTMLElement;
    expect(tile.style.getPropertyValue('--icon-tone')).toBe('#ffd45c');
    // A light club colour turns the drawing dark so it stays readable.
    expect(tile.getAttribute('data-ink')).toBe('dark');
  });
});
