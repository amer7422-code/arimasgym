import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vitest does not load stylesheets (a ?raw import reads as empty), and under jsdom import.meta.url is not a file
// address, so the test reads the file from the frontend folder (or the repository root) itself.
const cssPath = ['src/shared/ui/appIcon.css', 'frontend/src/shared/ui/appIcon.css']
  .map((relative) => resolve(process.cwd(), relative))
  .find((candidate) => existsSync(candidate));
const css = cssPath ? readFileSync(cssPath, 'utf8') : '';

// UI-ICONS-04 (icon batch 2): stylesheet rules that keep the owner's icon rules true as screens are added.
describe('icon stylesheet, batch 2', () => {
  it('finds the stylesheet', () => {
    expect(cssPath).toBeTruthy();
  });

  it('does not treat pale tiles as coloured surfaces', () => {
    // bg-emerald-5 / bg-rose-5 also matched bg-emerald-50 and bg-rose-50, so icons on pale tiles lost their job colour.
    expect(css).not.toContain('[class*="bg-emerald-5"]');
    expect(css).not.toContain('[class*="bg-rose-5"]');
    expect(css).toContain('[class*="bg-emerald-500"]');
    expect(css).toContain('[class*="bg-rose-500"]');
  });

  it('gives the newer drawings a job colour under both of their lucide names', () => {
    for (const name of ['award', 'heart', 'thumbs-up', 'smile', 'circle-help', 'help-circle', 'map-pin', 'earth', 'message-square', 'inbox']) {
      expect(css).toMatch(new RegExp(`\\.lucide-${name}[,)]`));
    }
  });

  it('puts notification card icons on a white tile in the liquid glass style only', () => {
    expect(css).toMatch(/\[data-accent-mode="liquid"\]:not\(\[data-color-icons="off"\]\) \.notification-icon \{[^}]*background: #fff;/);
  });
});
