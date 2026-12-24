import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BackArrow, BackChevron, ForwardArrow, ForwardChevron } from './DirectionIcons';

const SRC = ['src', join('frontend', 'src')]
  .map((item) => resolve(process.cwd(), item))
  .find((item) => existsSync(join(item, 'shared', 'ui', 'DirectionIcons.tsx'))) as string;

function screens(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return screens(path);
    return entry.endsWith('.tsx') && !entry.endsWith('.test.tsx') ? [path] : [];
  });
}

// APPLE-02: "back" points right in Arabic and left in English; "forward" is the other way round.
describe('direction icons', () => {
  it('draws the Arabic direction and turns it round in English', () => {
    expect(renderToStaticMarkup(<BackChevron />)).toContain('lucide-chevron-right');
    expect(renderToStaticMarkup(<ForwardChevron />)).toContain('lucide-chevron-left');
    expect(renderToStaticMarkup(<BackArrow />)).toContain('lucide-arrow-right');
    expect(renderToStaticMarkup(<ForwardArrow />)).toContain('lucide-arrow-left');
    for (const Icon of [BackChevron, ForwardChevron, BackArrow, ForwardArrow])
      expect(renderToStaticMarkup(<Icon />)).toContain('ltr:rotate-180');
  });

  it('lets no screen draw a left or right arrow that ignores the language', () => {
    const wrong = screens(SRC).flatMap((path) =>
      (readFileSync(path, 'utf8').match(/<(?:Chevron|Arrow)(?:Left|Right)\b[^>]*>/g) ?? [])
        .filter((tag) => !/(?:ltr|rtl):/.test(tag))
        .map((tag) => `${path.slice(SRC.length + 1)}: ${tag}`),
    );
    expect(wrong).toEqual([]);
  });
});
