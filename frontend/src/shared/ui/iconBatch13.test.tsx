import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { LucideIcon } from 'lucide-react';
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

const SRC = ['src', join('frontend', 'src')]
  .map((item) => resolve(process.cwd(), item))
  .find((item) => existsSync(join(item, 'shared', 'ui', 'solidGlyphs.tsx'))) as string;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : [];
  });
}

/**
 * Owner, 22 Dec: "استمر بنفس النهج الان و مستقبلا" (keep the same approach now and in the future). Every icon that
 * names a thing or an action comes from the solid registry (shared/ui/solidGlyphs.tsx). Only these controls stay
 * lucide strokes: a spinner, plus/minus/close/tick, arrows and chevrons, menus and grips, pins, panels, and refresh or
 * repeat marks. A new icon from lucide-react fails this test until it gets a solid drawing in the registry.
 */
const STROKE_CONTROLS = new Set([
  'LoaderCircle',
  'Plus',
  'Minus',
  'X',
  'Check',
  'CheckCheck',
  'ChevronLeft',
  'ChevronRight',
  'ChevronUp',
  'ChevronDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowUpRight',
  'ArrowUpDown',
  'ArrowLeftRight',
  'ArrowRightLeft',
  'Menu',
  'GripVertical',
  'Pin',
  'PinOff',
  'PanelLeft',
  'PanelRight',
  'PanelsTopLeft',
  'LayoutPanelTop',
  'RotateCcw',
  'RefreshCw',
  'Repeat',
  'Repeat2',
  'SlidersHorizontal',
]);

const KEEPS_CLASS: ReadonlyArray<[string, string]> = [
  ['Search', 'lucide-search'],
  ['Pencil', 'lucide-pencil'],
  ['Trash2', 'lucide-trash-2'],
  ['Save', 'lucide-save'],
  ['Download', 'lucide-download'],
  ['Eye', 'lucide-eye'],
  ['Activity', 'lucide-activity'],
  ['Handshake', 'lucide-handshake'],
  ['Globe2', 'lucide-globe-2'],
  ['WifiOff', 'lucide-wifi-off'],
  ['HelpCircle', 'lucide-circle-help'],
  ['Snowflake', 'lucide-snowflake'],
  ['Clock', 'lucide-clock'],
  ['LockKeyhole', 'lucide-lock-keyhole'],
  ['Settings2', 'lucide-settings-2'],
];

describe('solid drawings, batch 13', () => {
  it('adds the remaining lucide names to the solid registry', () => {
    for (const [name] of KEEPS_CLASS) expect(SOLID_LUCIDE_NAMES, name).toContain(name);
    expect(SOLID_LUCIDE_NAMES.length).toBeGreaterThanOrEqual(131);
  });

  it('draws filled shapes and keeps the lucide class of the outline it replaces', async () => {
    for (const [name, className] of KEEPS_CLASS) {
      const view = await render(createElement(exported(name), { className: 'h-5 w-5' }));
      const svg = view.querySelector('svg');
      expect(svg?.classList.contains('app-solid-glyph'), name).toBe(true);
      expect(svg?.classList.contains(className), name).toBe(true);
      expect(svg?.querySelectorAll('path').length, name).toBeGreaterThan(0);
    }
  });

  it('gives the action icons a job colour too (owner, 22 Dec: "Colour them")', () => {
    const css = readFileSync(join(SRC, 'shared', 'ui', 'appIcon.css'), 'utf8');
    const jobs: ReadonlyArray<[string, string]> = [
      ['save', 'fn-success'],
      ['search', 'fn-info'],
      ['eye', 'fn-info'],
      ['download', 'fn-info'],
      ['upload', 'fn-info'],
      ['log-in', 'fn-info'],
      ['pencil', 'fn-records'],
      ['copy', 'fn-records'],
      ['type', 'fn-records'],
      ['keyboard', 'fn-records'],
      ['eraser', 'fn-records'],
      ['moon', 'fn-time'],
    ];
    for (const [name, job] of jobs) {
      const rule = css.split('\n').find((line) => line.includes(`.lucide-${name},`) || line.includes(`.lucide-${name})`));
      expect(rule, name).toContain(`color: var(--${job})`);
    }
  });

  it('takes every icon that is not a stroke control from the solid registry, now and for future screens', () => {
    const lucideImport = /import\s*\{([^}]*)\}\s*from\s*'lucide-react'/g;
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(join('shared', 'ui', 'solidGlyphs.tsx'))) continue;
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(lucideImport)) {
        for (const raw of (match[1] ?? '').split(',')) {
          const item = raw.trim();
          if (!item || item.startsWith('type ')) continue;
          const name = item.split(' as ')[0]?.trim() ?? '';
          if (name === 'LucideIcon' || name === 'LucideProps') continue;
          if (!STROKE_CONTROLS.has(name)) offenders.push(`${file.slice(SRC.length + 1)}: ${name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
