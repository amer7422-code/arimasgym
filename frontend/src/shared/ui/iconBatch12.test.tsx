import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_ICONS, APP_ICON_NAMES, SECONDARY_GLYPH_MAP } from './AppIcon';

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linear(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((start) => channel(parseInt(hex.slice(start, start + 2), 16)));
  return [r ?? 0, g ?? 0, b ?? 0];
}

/** OKLab lightness, the measure the icon colours are set by. */
function lightness(hex: string): number {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

function contrastOnWhite(hex: string): number {
  const [r, g, b] = linear(hex);
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

function readSource(relative: string): string {
  const path = [relative, join('frontend', relative)].map((item) => resolve(process.cwd(), item)).find((item) => existsSync(item));
  expect(path, relative).toBeTruthy();
  return readFileSync(path ?? relative, 'utf8');
}

// UI-ICONS-12 (owner, 22 Dec, "يجب ان تكون حدة الالوان متساوية"): every icon colour has the same strength.
describe('icon colours of equal strength', () => {
  const sectionTones = Array.from(readSource('src/styles.css').matchAll(/--acc-[A-Za-z]+: (#[0-9a-f]{6});/g), (match) => match[1] ?? '');
  const jobTones = Array.from(readSource('src/shared/ui/appIcon.css').matchAll(/--fn-[a-z]+: (#[0-9a-f]{6});/g), (match) => match[1] ?? '');
  const registryTones = APP_ICON_NAMES.map((name) => APP_ICONS[name].tone).filter((tone) => tone.startsWith('#'));
  const all = [...sectionTones, ...jobTones, ...registryTones, ...Object.values(SECONDARY_GLYPH_MAP)];

  it('gives every icon colour the same lightness', () => {
    expect(all.length).toBeGreaterThan(60);
    for (const hex of all) expect(Math.abs(lightness(hex) - 0.58), hex).toBeLessThan(0.012);
  });

  it('keeps every icon colour readable on white and under a white drawing', () => {
    for (const hex of all) expect(contrastOnWhite(hex), hex).toBeGreaterThanOrEqual(3);
  });

  it('starts each tile gradient from its own lighter, stronger colour, not from white', () => {
    const css = readSource('src/shared/ui/appIcon.css');
    expect(css).toContain('--icon-glow-l: 0.05; --icon-glow-c: 1.08;');
    expect(css).toContain('calc(var(--icon-l) + var(--icon-glow-l))');
    expect(css).toContain('var(--lg-tile) 84%, #fff');
  });

  it('draws every tile in white, with no dark-ink exception', () => {
    for (const name of APP_ICON_NAMES) expect(APP_ICONS[name].ink, name).not.toBe('dark');
  });
});
