import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { contrastRatio } from '../clubIdentity';
import {
  APP_ICONS, ICON_ROLES, SECONDARY_GLYPH_MAP, isIconRole, secondaryGlyphColour, setClubIconAccents,
} from './AppIcon';
import IconFrame from './IconFrame';
import {
  persistSecondaryIconStyle, readSecondaryIconStyle, secondaryIconsStorageKey,
} from '../iconStylePreference';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Vitest does not load stylesheets, so the test reads appIcon.css from the frontend folder (or the repository root).
const cssPath = ['src/shared/ui/appIcon.css', 'frontend/src/shared/ui/appIcon.css']
  .map((relative) => resolve(process.cwd(), relative))
  .find((candidate) => existsSync(candidate));
const css = cssPath ? readFileSync(cssPath, 'utf8') : '';

const containers: HTMLElement[] = [];
afterEach(() => {
  containers.splice(0).forEach((element) => element.remove());
  setClubIconAccents('club-07', null);
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return container;
}

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

// UI-ICONS-07 (owner, 22 Dec): secondary icons on a white squircle, the drawing in the colour of its job.
describe('IconFrame white surface', () => {
  it('keeps the gradient tile as the default surface', async () => {
    const view = await render(<IconFrame name="notifications" />);
    const tile = view.querySelector('.icon-frame-tile');
    expect(view.querySelector('[data-icon-surface]')?.getAttribute('data-icon-surface')).toBe('solid');
    expect(tile?.classList.contains('app-icon-badge')).toBe(true);
    expect(tile?.classList.contains('icon-frame-white')).toBe(false);
  });

  it('draws a white tile with the colour of the job', async () => {
    const view = await render(<IconFrame name="complaints" role="danger" size="sm" variant="white-surface" />);
    const tile = view.querySelector<HTMLElement>('.icon-frame-tile');
    expect(view.querySelector('[data-icon-surface]')?.getAttribute('data-icon-surface')).toBe('white');
    expect(tile?.classList.contains('icon-frame-white')).toBe(true);
    // No gradient tile classes, so the liquid glass tile rules leave it white.
    expect(tile?.classList.contains('app-icon-badge')).toBe(false);
    expect(tile?.classList.contains('app-icon-toned')).toBe(false);
    expect(tile?.getAttribute('data-icon-role')).toBe('danger');
    expect(tile?.style.getPropertyValue('--icon-glyph')).toBe(SECONDARY_GLYPH_MAP.danger);
  });

  it('uses the registry colour when no job is given', async () => {
    const view = await render(<IconFrame name="growth" variant="white-surface" />);
    const tile = view.querySelector<HTMLElement>('.icon-frame-tile');
    expect(tile?.style.getPropertyValue('--icon-glyph')).toBe(APP_ICONS.growth.tone);
  });

  it('shows a near-black counter on white, from count or badgeCount', async () => {
    const view = await render(<IconFrame badgeCount={4} name="notifications" variant="white-surface" />);
    const counter = view.querySelector('.icon-frame-count');
    expect(counter?.textContent).toBe('+4');
    expect(counter?.classList.contains('icon-frame-count-white')).toBe(true);
    const both = await render(<IconFrame badgeCount={4} count={2} name="notifications" variant="white-surface" />);
    expect(both.querySelector('.icon-frame-count')?.textContent).toBe('+2');
  });

  it('applies a club colour only when it reads on white', async () => {
    setClubIconAccents('club-07', { notifications: '#7c3aed' });
    const view = await render(<IconFrame clubId="club-07" name="notifications" role="warning" variant="white-surface" />);
    expect(view.querySelector<HTMLElement>('.icon-frame-tile')?.style.getPropertyValue('--icon-glyph')).toBe('#7c3aed');
    // A pale club colour would be hard to see on white, so the job colour stays.
    expect(secondaryGlyphColour('notifications', 'warning', '#fde68a')).toBe(SECONDARY_GLYPH_MAP.warning);
  });
});

describe('secondary glyph colours', () => {
  it('keeps every job colour readable on white (3:1)', () => {
    for (const role of ICON_ROLES) {
      expect(contrastRatio(SECONDARY_GLYPH_MAP[role], '#ffffff')).toBeGreaterThanOrEqual(3);
    }
  });

  it('knows its roles', () => {
    expect(isIconRole('money')).toBe(true);
    expect(isIconRole('purple')).toBe(false);
  });
});

describe('secondary icon style preference', () => {
  it('uses white tiles by default and remembers plain', () => {
    const storage = memoryStorage();
    expect(readSecondaryIconStyle('u7', storage)).toBe('tile');
    persistSecondaryIconStyle('u7', 'plain', storage);
    expect(storage.getItem(secondaryIconsStorageKey('u7'))).toBe('plain');
    expect(readSecondaryIconStyle('u7', storage)).toBe('plain');
    expect(readSecondaryIconStyle('someone-else', storage)).toBe('tile');
  });
});

describe('icon stylesheet, white surface', () => {
  it('finds the stylesheet', () => {
    expect(cssPath).toBeTruthy();
  });

  it('draws the white tile with a light slate hairline', () => {
    expect(css).toContain('.icon-frame-white {');
    expect(css).toContain('border: 1px solid rgb(226 232 240 / 0.9);');
    expect(css).toContain('color: var(--icon-glyph, #475569);');
  });

  it('turns small icon buttons into white tiles unless the person chose plain icons', () => {
    expect(css).toContain(':not([data-secondary-icons="plain"]) .icon-button:not(.app-sidebar *)');
  });

  it('keeps the drawing on a white tile in its own colour, not the job rule of its name', () => {
    expect(css).toContain('.app-icon-toned, .icon-frame-white, .nav-icon-tile');
  });
});
