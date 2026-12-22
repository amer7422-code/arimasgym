import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { LucideIcon } from 'lucide-react';
import { APP_ICONS, APP_ICON_NAMES } from './AppIcon';
import * as Solid from './solidGlyphs';
import { SOLID_LUCIDE_NAMES } from './solidGlyphs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const containers: HTMLElement[] = [];
afterEach(() => {
  containers.splice(0).forEach((element) => element.remove());
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return container;
}

function exported(name: string): LucideIcon {
  const icon = (Solid as unknown as Record<string, LucideIcon | undefined>)[name];
  if (!icon) throw new Error(`no solid drawing named ${name}`);
  return icon;
}

// The lucide class each new solid drawing must keep, so the job colours in appIcon.css still find it.
const KEEPS_CLASS: ReadonlyArray<[string, string]> = [
  ['Send', 'lucide-send'],
  ['Ban', 'lucide-ban'],
  ['Library', 'lucide-library'],
  ['BadgeCheck', 'lucide-badge-check'],
  ['ShoppingCart', 'lucide-shopping-cart'],
  ['Settings', 'lucide-settings'],
  ['Hourglass', 'lucide-hourglass'],
  ['PlusCircle', 'lucide-circle-plus'],
  ['Star', 'lucide-star'],
];

// UI-ICONS-11 (owner, 22 Dec, "استمر"): the rest of the concept icons drawn solid, from the one registry.
describe('solid drawings, batch 11', () => {
  it('adds the next lucide names to the solid registry', () => {
    for (const name of ['Send', 'Ban', 'Palette', 'Dumbbell', 'Calculator', 'Briefcase', 'Settings', 'ConciergeBell']) {
      expect(SOLID_LUCIDE_NAMES, name).toContain(name);
    }
    expect(SOLID_LUCIDE_NAMES.length).toBeGreaterThanOrEqual(77);
  });

  it('draws filled shapes and keeps the lucide class of the outline it replaces', async () => {
    for (const [name, className] of KEEPS_CLASS) {
      const view = await render(createElement(exported(name), { className: 'h-5 w-5' }));
      const svg = view.querySelector('svg');
      expect(svg?.classList.contains('app-solid-glyph'), name).toBe(true);
      expect(svg?.classList.contains(className), name).toBe(true);
      const filled = Array.from(svg?.querySelectorAll('path') ?? []).filter((path) => path.getAttribute('fill') === 'currentColor');
      expect(filled.length, name).toBeGreaterThan(0);
    }
  });

  it('gives the remaining concept tiles a solid drawing', () => {
    expect(APP_ICONS.expiring.icon).toBe(Solid.SolidHourglass);
    expect(APP_ICONS.pos.icon).toBe(Solid.SolidShoppingCart);
    expect(APP_ICONS.administration.icon).toBe(Solid.SolidSettings);
    expect(APP_ICONS.services.icon).toBe(Solid.SolidConciergeBell);
    expect(APP_ICONS.branding.icon).toBe(Solid.SolidPalette);
    expect(APP_ICONS.fallback.icon).toBe(Solid.SolidShapes);
  });

  it('keeps most section tiles on solid drawings', () => {
    const solid = APP_ICON_NAMES.filter((name) => {
      const icon = APP_ICONS[name].icon as unknown as { displayName?: string };
      return (icon.displayName ?? '').startsWith('SolidGlyph(');
    });
    expect(solid.length / APP_ICON_NAMES.length).toBeGreaterThan(0.8);
  });
});
