import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../clubIdentity';

// APPLE-01: Apple's guidance on every screen, in the liquid glass style only.
function read(relative: string): string {
  const path = [relative, `frontend/${relative}`]
    .map((item) => resolve(process.cwd(), item))
    .find((item) => existsSync(item));
  return path ? readFileSync(path, 'utf8') : '';
}

const css = read('src/shared/ui/appleDesign.css').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const token = (name: string) =>
  new RegExp(`--${name}: (#[0-9a-f]{3,6});`).exec(css)?.[1] ?? '';

describe('Apple design layer', () => {
  it('changes nothing outside the liquid glass style, so the other styles stay a choice', () => {
    const selectors = css.match(/^[^\S\n]*[^\s@}][^{}\n]*(?=\{)/gm) ?? [];
    expect(selectors.length).toBeGreaterThan(50);
    for (const selector of selectors)
      expect(selector.trim()).toMatch(
        /^(?:\[data-accent-mode="liquid"\]|\):is\(:hover)/,
      );
  });

  it('is loaded after the shared styles it builds on', () => {
    const main = read('src/main.tsx');
    expect(main.indexOf('appleDesign.css')).toBeGreaterThan(
      main.indexOf('appIcon.css'),
    );
    expect(main.indexOf('appleDesign.css')).toBeGreaterThan(
      main.indexOf('uiKit.css'),
    );
  });

  it('keeps small words readable on buttons, choices and the banner', () => {
    for (const name of [
      'ap-accent',
      'ap-accent-press',
      'ap-danger',
      'ap-danger-press',
    ])
      expect(
        contrastRatio(token(name), '#ffffff'),
        name,
      ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(token('ap-accent-text'), token('ap-accent-tint')),
    ).toBeGreaterThanOrEqual(4.5);
    // The grey capsule over a white card: rgb(118 118 128) at 20% while it is pressed.
    expect(
      contrastRatio(token('ap-accent-text'), '#e4e4e6'),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(token('ap-danger-text'), '#e4e4e6'),
    ).toBeGreaterThanOrEqual(4.5);
    const banner = /--ap-hero: ([^;]+);/.exec(css)?.[1] ?? '';
    const colours = banner.match(/#[0-9a-f]{6}/g) ?? [];
    expect(colours).toHaveLength(3);
    for (const colour of colours)
      expect(contrastRatio(colour, '#ffffff'), colour).toBeGreaterThanOrEqual(
        4.5,
      );
  });

  it('keeps a drawing readable on every section and job colour', () => {
    const colours = [...css.matchAll(/--(?:acc|fn)-\w+: (#[0-9a-f]{6});/g)].map(
      (match) => match[1] ?? '',
    );
    expect(colours.length).toBeGreaterThan(30);
    for (const colour of colours)
      expect(contrastRatio(colour, '#ffffff'), colour).toBeGreaterThanOrEqual(
        3,
      );
  });

  it('gives every section a colour of its own', () => {
    const colours = [...css.matchAll(/--acc-\w+: (#[0-9a-f]{6});/g)].map(
      (match) => match[1] ?? '',
    );
    expect(colours).toHaveLength(29);
    expect(new Set(colours).size).toBe(colours.length);
  });

  it('respects reduced transparency, more contrast and reduced motion', () => {
    for (const query of [
      'prefers-reduced-transparency: reduce',
      'prefers-contrast: more',
      'prefers-reduced-motion: reduce',
    ])
      expect(css).toContain(`@media (${query})`);
  });
});
