import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// Vitest does not load stylesheets (a ?raw import reads as empty), so the test reads the file itself.
const css = readFileSync(new URL('./appIcon.css', import.meta.url), 'utf8');

// UI-ICONS-04 (icon batch 2): stylesheet rules that keep the owner's icon rules true as screens are added.
describe('icon stylesheet, batch 2', () => {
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
