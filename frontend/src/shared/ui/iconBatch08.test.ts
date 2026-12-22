import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vitest does not load stylesheets, so the test reads appIcon.css from the frontend folder (or the repository root).
const cssPath = ['src/shared/ui/appIcon.css', 'frontend/src/shared/ui/appIcon.css']
  .map((relative) => resolve(process.cwd(), relative))
  .find((candidate) => existsSync(candidate));
const css = cssPath ? readFileSync(cssPath, 'utf8') : '';

const tileRule = ':not([data-secondary-icons="plain"]) :is(h1, h2, h3, h4, summary) > svg.lucide:first-child';

// UI-ICONS-08 (owner, 22 Dec): the icon that starts a section heading sits on a small white squircle.
describe('icon stylesheet, heading tiles', () => {
  it('finds the stylesheet', () => {
    expect(cssPath).toBeTruthy();
  });

  it('draws a white tile with the light hairline around a heading icon, without resizing the drawing', () => {
    const start = css.indexOf(`${tileRule}:not(`);
    expect(start).toBeGreaterThan(-1);
    const body = css.slice(css.indexOf('{', start), css.indexOf('}', start));
    expect(body).toContain('box-sizing: content-box;');
    expect(body).toContain('background: #fff;');
    expect(body).toContain('border: 1px solid rgb(226 232 240 / 0.9);');
    expect(body).not.toMatch(/\b(width|height):/);
  });

  it('gives every job colour to heading icons too, but not in the sidebar or on dark surfaces', () => {
    const overrides = css.split('\n').filter((line) => line.includes(tileRule) && line.includes('{ color: var(--fn-'));
    expect(overrides).toHaveLength(11);
    for (const line of overrides) expect(line).toContain(':not(:is(.app-sidebar,');
  });

  it('only applies in the liquid glass style with colour on and secondary tiles on', () => {
    for (const line of css.split('\n').filter((entry) => entry.includes(tileRule))) {
      expect(line.startsWith('[data-accent-mode="liquid"]:not([data-color-icons="off"]):not([data-secondary-icons="plain"])')).toBe(true);
    }
  });
});
