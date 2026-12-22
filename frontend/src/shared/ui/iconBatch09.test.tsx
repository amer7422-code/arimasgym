import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { LucideIcon } from 'lucide-react';
import { APP_ICONS } from './AppIcon';
import * as Solid from './solidGlyphs';
import { SOLID_GLYPHS, SOLID_LUCIDE_NAMES } from './solidGlyphs';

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

// The lucide class each solid drawing must keep, so the job colours in appIcon.css still find it.
const KEEPS_CLASS: ReadonlyArray<[string, string]> = [
  ['AlertCircle', 'lucide-circle-alert'],
  ['CheckCircle2', 'lucide-circle-check'],
  ['Info', 'lucide-info'],
  ['Users', 'lucide-users'],
  ['UserRound', 'lucide-user-round'],
  ['Wallet', 'lucide-wallet'],
  ['Banknote', 'lucide-banknote'],
  ['ShieldCheck', 'lucide-shield-check'],
  ['CalendarDays', 'lucide-calendar-days'],
  ['Building2', 'lucide-building-2'],
  ['Package', 'lucide-package'],
];

function exported(name: string): LucideIcon {
  const icon = (Solid as unknown as Record<string, LucideIcon | undefined>)[name];
  if (!icon) throw new Error(`no solid drawing named ${name}`);
  return icon;
}

// UI-ICONS-09 (owner, 22 Dec): solid drawings for the most used concepts, from the one registry, no new package.
describe('solid drawings, batch 9', () => {
  it('has a solid drawing for every lucide name it replaces', () => {
    const solids = new Set<LucideIcon>(Object.values(SOLID_GLYPHS));
    expect(SOLID_LUCIDE_NAMES.length).toBeGreaterThanOrEqual(20);
    for (const name of SOLID_LUCIDE_NAMES) expect(solids.has(exported(name)), name).toBe(true);
  });

  it('draws filled shapes and keeps the lucide class of the outline it replaces', async () => {
    for (const [name, className] of KEEPS_CLASS) {
      const view = await render(createElement(exported(name), { className: 'h-5 w-5' }));
      const svg = view.querySelector('svg');
      expect(svg?.classList.contains('app-solid-glyph'), name).toBe(true);
      expect(svg?.classList.contains(className), name).toBe(true);
      expect(svg?.classList.contains('h-5'), name).toBe(true);
      const filled = Array.from(svg?.querySelectorAll('path') ?? []).filter((path) => path.getAttribute('fill') === 'currentColor');
      expect(filled.length, name).toBeGreaterThan(0);
    }
  });

  it('uses the solid drawings for the main section tiles', () => {
    expect(APP_ICONS.home.icon).toBe(Solid.SolidDashboard);
    expect(APP_ICONS.members.icon).toBe(Solid.SolidUsers);
    expect(APP_ICONS.cash.icon).toBe(Solid.SolidWallet);
    expect(APP_ICONS.roles.icon).toBe(Solid.SolidShieldCheck);
    expect(APP_ICONS.products.icon).toBe(Solid.SolidPackage);
    expect(APP_ICONS.orders.icon).toBe(Solid.SolidReceipt);
  });

  it('no screen takes these drawings from lucide-react any more', () => {
    const srcRoot = ['src', 'frontend/src'].map((relative) => resolve(process.cwd(), relative)).find((path) => existsSync(path));
    expect(srcRoot).toBeTruthy();
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(path);
      }
    };
    walk(srcRoot ?? '');
    const offenders: string[] = [];
    for (const file of files) {
      const match = readFileSync(file, 'utf8').match(/import \{([^}]*)\} from 'lucide-react'/);
      if (!match) continue;
      const names = (match[1] ?? '').split(',').map((item) => (item.trim().split(' as ')[0] ?? '').trim());
      for (const name of SOLID_LUCIDE_NAMES) if (names.includes(name)) offenders.push(`${file}: ${name}`);
    }
    expect(offenders).toEqual([]);
  });
});
