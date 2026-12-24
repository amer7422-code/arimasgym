import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../clubIdentity';

// APPLE-02: the smaller points of Apple's guidance, in the liquid glass style only.
function read(relative: string): string {
  const path = [relative, `frontend/${relative}`]
    .map((item) => resolve(process.cwd(), item))
    .find((item) => existsSync(item));
  return path ? readFileSync(path, 'utf8') : '';
}

const css = read('src/shared/ui/appleDetails.css').replace(/\/\*[\s\S]*?\*\//g, '');

describe('Apple details layer', () => {
  it('changes nothing outside the liquid glass style', () => {
    const selectors = css.match(/^[^\S\n]*[^\s@}][^{}\n]*(?=\{)/gm) ?? [];
    expect(selectors.length).toBeGreaterThan(30);
    for (const selector of selectors) expect(selector.trim()).toMatch(/^\[data-accent-mode="liquid"\]/);
  });

  it('is loaded after the layer it builds on', () => {
    const main = read('src/main.tsx');
    expect(main.indexOf('appleDetails.css')).toBeGreaterThan(main.indexOf('appleDesign.css'));
  });

  it('never spaces out joined Arabic letters, and leaves codes alone', () => {
    expect(css).toMatch(/\[dir="rtl"\] \[class\*="tracking-"\]:not\(\[dir="ltr"\], \[dir="ltr"\] \*\) \{ letter-spacing: 0; \}/);
  });

  it('shows the chosen view of a switch as a white segment, also while it is pressed', () => {
    // The blue tint of other choices would win over it, so appleDesign.css leaves these two kinds of button out.
    const tint = read('src/shared/ui/appleDesign.css').match(/button[^\n]*\[aria-pressed="true"\], \[aria-selected="true"\][^\n]*/g) ?? [];
    expect(tint.length).toBeGreaterThan(0);
    for (const line of tint) expect(line).toContain('button:not([role="tab"], .view-switch > *)');
    expect(css).toContain('.view-switch > button[type="button"][aria-pressed="true"]) {\n  background: #fff;');
  });

  it('keeps the words inside an empty field and the clear button readable', () => {
    const placeholder = /::placeholder \{ color: (#[0-9a-f]{6})/.exec(css)?.[1] ?? '';
    expect(contrastRatio(placeholder, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    const clear = /\.search-clear \{[^}]*color: (#[0-9a-f]{6})/.exec(css)?.[1] ?? '';
    // On its grey disc: rgb(118 118 128) at 20% over white.
    expect(contrastRatio(clear, '#e4e4e6')).toBeGreaterThanOrEqual(3);
  });

  it('keeps fields at 16 points or more under a finger, so Safari does not zoom the page', () => {
    expect(css).toContain('font-size: max(1rem, 16px)');
  });

  it('respects more contrast, forced colours and reduced motion', () => {
    for (const query of ['prefers-contrast: more', 'forced-colors: active', 'prefers-reduced-motion: reduce'])
      expect(css).toContain(`(${query})`);
    // A waiting mark goes on moving gently: a still one looks like a page that has stopped.
    expect(css).toMatch(/\.animate-spin \{ animation: ap-wait [^;]*infinite !important; \}/);
  });
});
