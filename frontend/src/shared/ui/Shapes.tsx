import type { CSSProperties } from "react";
import { formatDate } from "../formatters";
import { contactChannelSymbol, paymentMethod } from "./statusSymbols";

// APPLE-04: Apple's shapes that carry a fact at a glance: the ring that closes as something is used up or paid, the circle
// with a person's first letter, and the drawing beside a payment. Their looks are in appleSymbols.css.

type RingTone = "success" | "warning" | "danger" | "info";

export type ProgressRingProps = {
  /** How much of the whole, from 0 to `max`. */
  value: number;
  max: number;
  /** The whole fact in words, for a screen reader and under the pointer. The ring never stands alone. */
  label: string;
  /** Short text in the middle: a number or a percentage. */
  centre: string;
  tone?: RingTone;
};

export function ringShare(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)));
}

/** Starts at the top and closes clockwise in both languages, like the rings on Apple's devices. */
export function ProgressRing({
  value,
  max,
  label,
  centre,
  tone = "success",
}: ProgressRingProps) {
  const share = ringShare(value, max);
  return (
    <span
      aria-label={label}
      className="progress-ring"
      data-centre={centre}
      data-long={centre.length > 3 || undefined}
      data-tone={tone}
      role="img"
      title={label}
    >
      <svg aria-hidden="true" viewBox="0 0 48 48">
        <circle className="progress-ring-track" cx="24" cy="24" r="20" />
        {share > 0 && (
          <circle
            className="progress-ring-value"
            cx="24"
            cy="24"
            pathLength={100}
            r="20"
            strokeDasharray={`${share} 100`}
            transform="rotate(-90 24 24)"
          />
        )}
      </svg>
    </span>
  );
}

const DAY = 86_400_000;
const dayNumber = (value: string) =>
  Date.UTC(
    Number(value.slice(0, 4)),
    Number(value.slice(5, 7)) - 1,
    Number(value.slice(8, 10)),
  ) / DAY;

/** Days of a subscription that are still ahead, and how many it had. Null when the dates cannot be read. */
export function daysLeft(
  startDate: string,
  endDate: string,
  now: Date = new Date(),
): { left: number; total: number } | null {
  const start = dayNumber(startDate);
  const end = dayNumber(endDate);
  if (!startDate || !endDate || !Number.isFinite(start) || !Number.isFinite(end) || end < start)
    return null;
  const today =
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY;
  const total = Math.max(1, end - start);
  return { left: Math.min(total, Math.max(0, end - today)), total };
}

const HUES = 8;

/** One letter for an Arabic name, because two would join into a word; two for a name in Latin letters. */
export function monogramLetters(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? "")[0] ?? "";
  if (!first || /[\u0600-\u06ff]/.test(first)) return first;
  const last =
    words.length > 1
      ? (Array.from(words[words.length - 1] ?? "")[0] ?? "")
      : "";
  return (first + last).toUpperCase();
}

/** The same person always gets the same colour, on every screen. */
export function monogramHue(key: string): number {
  let sum = 0;
  for (const letter of key)
    sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 997;
  return sum % HUES;
}

/** A circle with the person's first letter. The letters are drawn by the stylesheet, so the name is never read twice. */
export function Monogram({
  name,
  id,
  size = "sm",
}: {
  name: string;
  id?: string;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <span
      aria-hidden="true"
      className="monogram"
      data-hue={monogramHue(id ?? name)}
      data-letters={monogramLetters(name)}
      data-size={size}
    />
  );
}

export function PaymentMethodMark({
  method,
  isArabic,
}: {
  method: string;
  isArabic: boolean;
}) {
  const { name, symbol: Symbol } = paymentMethod(method, isArabic);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Symbol aria-hidden="true" className="payment-symbol h-4 w-4 shrink-0" />
      {name}
    </span>
  );
}

type LevelBarProps = {
  value: number;
  max: number;
  /** "left": what remains of an allowance. "used": how full something is. "compare": this row beside the largest one,
   *  which never warns. */
  kind: "left" | "used" | "compare";
  /** As long as the card it stands in, for bars that are read one under the other. */
  wide?: boolean;
};

export function levelTone(
  value: number,
  max: number,
  kind: LevelBarProps["kind"],
): RingTone {
  if (kind === "compare") return "info";
  const share = value / max;
  if (kind === "left")
    return share <= 0 ? "danger" : share <= 0.2 ? "warning" : "success";
  return share >= 1 ? "danger" : share >= 0.8 ? "warning" : "info";
}

/** A thin bar beside words that already say the numbers, so a screen reader is told nothing twice. */
export function LevelBar({ value, max, kind, wide }: LevelBarProps) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="level-bar"
      data-tone={levelTone(value, max, kind)}
      data-wide={wide || undefined}
    >
      <span
        className="level-bar-fill"
        style={{ "--share": `${ringShare(value, max)}%` } as CSSProperties}
      />
    </span>
  );
}

// A date with no hour belongs to the calendar, not to a time zone: 24 December stays 24 December on every device.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z)?$/;

/** The month over the day, like a page of a desk calendar. It stands beside the full date, never in its place. */
export function DateTile({
  date,
  locale,
  tone = "neutral",
}: {
  date: string;
  locale: string;
  tone?: "neutral" | "warning" | "danger";
}) {
  if (Number.isNaN(Date.parse(date))) return null;
  const zone = DATE_ONLY.test(date) ? { timeZone: "UTC" } : {};
  return (
    <span
      aria-hidden="true"
      className="date-tile"
      data-day={formatDate(date, locale, { day: "numeric", ...zone })}
      data-month={formatDate(date, locale, { month: "short", ...zone })}
      data-tone={tone}
    />
  );
}

export function ContactChannelMark({
  channel,
  name,
}: {
  channel: string;
  name: string;
}) {
  const Symbol = contactChannelSymbol(channel);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Symbol aria-hidden="true" className="payment-symbol h-4 w-4 shrink-0" />
      {name}
    </span>
  );
}
