import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../clubIdentity";

// APPLE-03: the dark look belongs to the liquid glass style and to the screen, and its words stay readable.
function read(relative: string): string {
  const path = [relative, `frontend/${relative}`]
    .map((item) => resolve(process.cwd(), item))
    .find((item) => existsSync(item));
  return path ? readFileSync(path, "utf8") : "";
}

const css = read("src/shared/ui/appleDark.css").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
/** The first value a variable gets, which is the ordinary dark one (more contrast comes later in the file). */
const value = (name: string): string =>
  new RegExp(`${name}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? "";

const HUES = [
  "rose",
  "amber",
  "orange",
  "emerald",
  "green",
  "teal",
  "sky",
  "blue",
  "indigo",
  "violet",
];

describe("Apple dark look", () => {
  it("changes nothing outside the dark look of the liquid glass style", () => {
    const selectors = css.match(/^[^\S\n]*[^\s@}][^{}\n]*(?=\{)/gm) ?? [];
    expect(selectors.length).toBeGreaterThan(80);
    for (const selector of selectors) {
      const text = selector.trim();
      // Two rules act before a style is known: the first paint on a dark device, and the ghost of a moving card.
      if (
        text === ":root:not([data-appearance])" ||
        text.includes(".morph-glider")
      )
        continue;
      expect(text).toContain('[data-appearance="dark"]');
      expect(text).toContain('[data-accent-mode="liquid"]');
    }
  });

  it("leaves paper white", () => {
    const queries = css.match(/@media[^{]+/g) ?? [];
    expect(queries.length).toBeGreaterThan(3);
    for (const query of queries) expect(query).toMatch(/^@media screen/);
  });

  it("is loaded after the layers it recolours", () => {
    const main = read("src/main.tsx");
    expect(main.indexOf("appleDark.css")).toBeGreaterThan(
      main.indexOf("appleDetails.css"),
    );
    expect(main).toContain("startAppearance();");
  });

  it("keeps grey words readable on each of the three surfaces", () => {
    const surfaces = [
      value("--ap-card"),
      value("--color-slate-50"),
      value("--color-slate-100"),
    ];
    for (const surface of surfaces) {
      for (const step of [500, 600, 700, 800, 900]) {
        expect(
          contrastRatio(value(`--color-slate-${step}`), surface),
          `slate-${step} on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(HUES)(
    "keeps %s words readable on their own tint and on a card",
    (hue) => {
      const words = value(`--color-${hue}-700`);
      for (const surface of [
        value(`--color-${hue}-50`),
        value(`--color-${hue}-100`),
        value("--ap-card"),
      ]) {
        expect(
          contrastRatio(words, surface),
          `${hue}-700 on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it('writes errors and the danger badge in a red that reads on the dark surfaces', () => {
    expect(css).toMatch(/\.text-danger \{ color: var\(--ap-danger-text\); \}/);
    for (const surface of [value('--ui-danger-subtle'), value('--ap-card'), value('--color-slate-50')])
      expect(contrastRatio(value('--ap-danger-text'), surface), surface).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps white words readable on the coloured surfaces that carry them", () => {
    for (const name of [
      "bg-teal-700",
      "bg-teal-800",
      "bg-amber-700",
      "bg-indigo-600",
      "bg-emerald-500",
    ]) {
      const surface =
        new RegExp(`\\.${name} \\{ background-color: (#[0-9a-f]{6})`).exec(
          css,
        )?.[1] ?? "";
      expect(contrastRatio("#ffffff", surface), name).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it("draws every job colour at one strength", () => {
    const lightness = [...css.matchAll(/--fn-[a-z]+: oklch\((0\.\d+) /g)].map(
      (match) => match[1],
    );
    expect(lightness.length).toBeGreaterThan(8);
    expect(new Set(lightness).size).toBe(1);
  });

  it("respects more contrast and less transparency", () => {
    for (const query of [
      "prefers-contrast: more",
      "prefers-reduced-transparency: reduce",
    ])
      expect(css).toContain(`(${query})`);
  });
});
