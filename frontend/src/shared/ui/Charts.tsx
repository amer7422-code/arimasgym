import {
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { formatNumber } from "../formatters";
import { ringShare } from "./Shapes";

// APPLE-06: Apple's guidance on charts. Common shapes only (bars, and one bar cut into parts), a line of words that says
// the main point first, few grid lines with familiar numbers, and a plot that answers a finger or the arrow keys
// anywhere on it. The numbers always stay on the page as text. The looks are in appleSymbols.css.

/** The top of the scale: a familiar number at or above the highest value, whose half is a whole number too. */
export function scaleTop(highest: number): number {
  if (!Number.isFinite(highest) || highest <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(highest));
  const step = [1, 2, 4, 6, 8, 10].find(
    (item) => item * power >= highest && (item > 1 || power > 1),
  );
  return (step ?? 10) * power;
}

export type ChartBar = {
  key: string;
  /** The whole name of the bar, such as a full date. */
  label: string;
  /** The same name in a few letters, for the line under the plot. */
  short: string;
  /** Null when the number may not be shown. */
  value: number | null;
};

type BarSeriesProps = {
  bars: ChartBar[];
  /** What the chart is about, for a screen reader. */
  name: string;
  /** The main point in one line, shown above the plot. */
  summary: string;
  valueText: (value: number) => string;
  hiddenText?: string;
  /** The end of a scale that has one, such as 5 for a score out of 5. */
  outOf?: number;
  /** The bar read out before one is picked: the highest, or the newest that has a number. */
  opensOn?: "highest" | "newest";
  /** A bar to open on instead, such as the month of the screen around the chart, when it has a number. */
  opensOnKey?: string;
  locale: string;
  isArabic: boolean;
};

/** Up to this many bars, the axis names each of them. */
const NAMED_BARS = 7;

/** Bars over time. In Arabic the first one stands on the right. Fewer than two bars, or nothing but zeros, draw nothing. */
export function BarSeries({
  bars,
  name,
  summary,
  valueText,
  hiddenText = "—",
  outOf,
  opensOn = "highest",
  opensOnKey,
  locale,
  isArabic,
}: BarSeriesProps) {
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const highest = Math.max(0, ...bars.map((bar) => bar.value ?? 0));
  if (bars.length < 2 || highest <= 0) return null;

  const peak =
    opensOn === "newest"
      ? bars.reduce((last, bar, at) => (bar.value === null ? last : at), 0)
      : bars.findIndex((bar) => bar.value === highest);
  const found = bars.findIndex((bar) => bar.key === pickedKey);
  const asked = bars.findIndex(
    (bar) => bar.key === opensOnKey && bar.value !== null,
  );
  const index = found >= 0 ? found : asked >= 0 ? asked : peak;
  const shown = bars[index];
  if (!shown) return null;
  const top = outOf ?? scaleTop(highest);
  const reading = (bar: ChartBar) =>
    bar.value === null ? hiddenText : valueText(bar.value);

  function pick(next: number) {
    const bar = bars[Math.min(bars.length - 1, Math.max(0, next))];
    if (bar) setPickedKey(bar.key);
  }

  function pickAt(event: PointerEvent<HTMLDivElement>) {
    const area = event.currentTarget.getBoundingClientRect();
    if (area.width <= 0) return;
    const across = (event.clientX - area.left) / area.width;
    pick(Math.floor((isArabic ? 1 - across : across) * bars.length));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const later = isArabic ? "ArrowLeft" : "ArrowRight";
    const earlier = isArabic ? "ArrowRight" : "ArrowLeft";
    const next = {
      [later]: index + 1,
      [earlier]: index - 1,
      ArrowUp: index + 1,
      ArrowDown: index - 1,
      Home: 0,
      End: bars.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    pick(next);
  }

  // A few bars have their own name each, under the bar; many have the first, the middle and the last.
  const few = bars.length <= NAMED_BARS;
  const middle = bars[Math.floor((bars.length - 1) / 2)];
  const named = few ? bars : [bars[0], middle, bars[bars.length - 1]];

  return (
    <figure className="bar-chart">
      <figcaption className="bar-chart-summary">{summary}</figcaption>
      <p aria-hidden="true" className="bar-chart-reading">
        <span>{shown.label}</span>
        <strong>{reading(shown)}</strong>
      </p>
      <div className="bar-chart-plot">
        {[top, top / 2, 0].map((line) => (
          <span
            aria-hidden="true"
            className="bar-chart-line"
            data-label={formatNumber(line, locale, {
              notation: "compact",
              maximumFractionDigits: 1,
            })}
            key={line}
            style={{ "--at": `${ringShare(line, top)}%` } as CSSProperties}
          />
        ))}
        <div
          aria-label={name}
          aria-valuemax={bars.length}
          aria-valuemin={1}
          aria-valuenow={index + 1}
          aria-valuetext={`${shown.label}: ${reading(shown)}`}
          className="bar-chart-bars"
          data-many={bars.length > 45 || undefined}
          data-picking={found >= 0 || undefined}
          onKeyDown={onKeyDown}
          onPointerDown={pickAt}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse" || event.buttons > 0)
              pickAt(event);
          }}
          role="slider"
          tabIndex={0}
        >
          {bars.map((bar, position) => (
            <span
              className="bar-chart-bar"
              data-hidden={bar.value === null || undefined}
              data-picked={position === index || undefined}
              key={bar.key}
              style={
                {
                  "--share": `${bar.value === null ? 100 : Math.min(100, Math.max(0, (bar.value / top) * 100))}%`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="bar-chart-axis"
        data-few={few || undefined}
      >
        {named.map((bar) => bar && <span key={bar.key}>{bar.short}</span>)}
      </div>
    </figure>
  );
}

const PART_COLOURS = 5;

/** The small mark that ties a line of words to its part of the bar. */
export function ChartKey({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className="chart-key"
      data-part={index % PART_COLOURS}
    />
  );
}

/** A part's share of the whole in words, such as "62%". Null when there is no whole. */
export function shareText(
  value: number,
  values: number[],
  locale: string,
): string | null {
  const whole = values.reduce((sum, item) => sum + Math.max(0, item), 0);
  if (whole <= 0) return null;
  return formatNumber(Math.max(0, value) / whole, locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });
}

/** One bar cut into the parts of a whole. The words and numbers stand beside it with a ChartKey each, so it is silent
 *  for a screen reader. A single part, or none, draws nothing. */
export function PartsBar({ values }: { values: number[] }) {
  const whole = values.reduce((sum, item) => sum + Math.max(0, item), 0);
  if (values.filter((item) => item > 0).length < 2) return null;
  return (
    <span aria-hidden="true" className="parts-bar">
      {values.map(
        (value, index) =>
          value > 0 && (
            <span
              className="parts-bar-part"
              data-part={index % PART_COLOURS}
              key={index}
              style={
                { "--share": `${(value / whole) * 100}%` } as CSSProperties
              }
            />
          ),
      )}
    </span>
  );
}

/** Up or down since another period: an arrow, the number and a colour. The arrow has a word for a screen reader. */
export function ChangeMark({
  change,
  text,
  goodWhenUp = true,
  isArabic,
}: {
  change: number;
  text: string;
  goodWhenUp?: boolean;
  isArabic: boolean;
}) {
  if (change === 0) return <span className="tabular-nums">{text}</span>;
  const up = change > 0;
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <span
      className="change-mark"
      data-tone={up === goodWhenUp ? "good" : "bad"}
    >
      <Arrow aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      <span className="sr-only">
        {up ? (isArabic ? "زيادة" : "Up") : isArabic ? "انخفاض" : "Down"}
      </span>
      <span dir="ltr">{text}</span>
    </span>
  );
}
