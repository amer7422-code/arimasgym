import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { LucideIcon } from 'lucide-react';
import { APP_ICONS, SECONDARY_GLYPH_MAP } from './AppIcon';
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
  ['AlertTriangle', 'lucide-triangle-alert'],
  ['Bell', 'lucide-bell'],
  ['UserCheck', 'lucide-user-check'],
  ['ClipboardList', 'lucide-clipboard-list'],
  ['Archive', 'lucide-archive'],
  ['CalendarClock', 'lucide-calendar-clock'],
  ['QrCode', 'lucide-qr-code'],
  ['BarChart3', 'lucide-chart-column'],
  ['Lock', 'lucide-lock'],
  ['Phone', 'lucide-phone'],
  ['Store', 'lucide-store'],
  ['PlayCircle', 'lucide-circle-play'],
];

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function contrastOnWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => channel(parseInt(hex.slice(start, start + 2), 16)));
  const luminance = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  return 1.05 / (luminance + 0.05);
}

// UI-ICONS-10 (owner, 22 Dec): the next most used concepts drawn solid, and the icon colours a little more vivid.
describe('solid drawings and vivid colours, batch 10', () => {
  it('adds the next lucide names to the solid registry', () => {
    for (const name of ['Archive', 'CalendarClock', 'CalendarPlus', 'Camera', 'ImagePlus', 'QrCode', 'Tags', 'Printer', 'Lock', 'FileText', 'Sparkles', 'Zap']) {
      expect(SOLID_LUCIDE_NAMES, name).toContain(name);
    }
    expect(SOLID_LUCIDE_NAMES.length).toBeGreaterThanOrEqual(49);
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

  it('uses the solid drawings for more section tiles', () => {
    expect(APP_ICONS.followUps.icon).toBe(Solid.SolidCalendarClock);
    expect(APP_ICONS.plans.icon).toBe(Solid.SolidTags);
    expect(APP_ICONS.invoices.icon).toBe(Solid.SolidFileText);
    expect(APP_ICONS.myAttendance.icon).toBe(Solid.SolidQrCode);
    expect(APP_ICONS.whatsappMessages.icon).toBe(Solid.SolidMessageText);
  });

  it('keeps every job colour readable on a white tile', () => {
    for (const [role, hex] of Object.entries(SECONDARY_GLYPH_MAP)) {
      expect(contrastOnWhite(hex), role).toBeGreaterThanOrEqual(3);
    }
  });

  it('lifts the icon colours from one setting, with a fallback for older browsers', () => {
    const cssPath = ['src/shared/ui/appIcon.css', 'frontend/src/shared/ui/appIcon.css']
      .map((relative) => resolve(process.cwd(), relative))
      .find((path) => existsSync(path));
    expect(cssPath).toBeTruthy();
    const css = readFileSync(cssPath ?? join('.', 'missing'), 'utf8');
    expect(css).toContain('--icon-vivid: 1; --icon-l: 0.58;');
    expect(css).toContain('@supports (color: oklch(from red l c h))');
    expect(css).toContain('calc(c * var(--icon-vivid))');
    expect(css).not.toContain('var(--lg-tile) 68%, #fff');
  });
});
