import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { useSeenOnce } from './useSeenOnce';

// Adapted from Magic UI's NumberTicker (MIT, see LICENSE.md in this folder). The original drives a spring from an
// animation library; this one counts with requestAnimationFrame and changes only the text, so it needs no styles.

type NumberTickerProps = Omit<ComponentPropsWithoutRef<'span'>, 'children'> & {
  value: number;
  /** False shows the final number straight away, with no counting. */
  active: boolean;
  /** Seconds to wait before counting. */
  delay?: number;
  /** Seconds the count takes. */
  duration?: number;
  decimalPlaces?: number;
};

function format(value: number, decimalPlaces: number): string {
  return Intl.NumberFormat('en-US', { minimumFractionDigits: decimalPlaces, maximumFractionDigits: decimalPlaces }).format(Number(value.toFixed(decimalPlaces)));
}

/** A number that counts up to its value the first time it comes into view. Screen readers get the final value. */
export function NumberTicker({ active, value, delay = 0, duration = 1.2, decimalPlaces = 0, className, ...props }: NumberTickerProps) {
  // The counting text is written only here, never by React, so React never holds a stale text node.
  const ref = useRef<HTMLSpanElement>(null);
  const counted = useRef(false);
  const shownValue = useRef(0);
  const seen = useSeenOnce(ref, active, '0px');
  const canCount = active && typeof IntersectionObserver !== 'undefined' && typeof requestAnimationFrame !== 'undefined';

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    if (!canCount) {
      element.textContent = format(value, decimalPlaces);
      return undefined;
    }
    // UI-MOTION-02: after the first count, a new value (the data refreshed) counts on from the value
    // already shown instead of starting again from zero.
    const from = counted.current ? shownValue.current : 0;
    element.textContent = format(from, decimalPlaces);
    if (!seen) return undefined;
    let frame = 0;
    let start: number | null = null;
    const wait = counted.current ? 0 : delay;
    const length = counted.current ? Math.min(duration, 0.7) : duration;
    const step = (now: number) => {
      start ??= now + wait * 1000;
      const progress = Math.min(1, Math.max(0, (now - start) / (length * 1000)));
      const eased = 1 - (1 - progress) ** 3;
      shownValue.current = from + (value - from) * eased;
      element.textContent = format(shownValue.current, decimalPlaces);
      if (progress < 1) frame = requestAnimationFrame(step);
      else counted.current = true;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      element.textContent = format(value, decimalPlaces);
      // A count that had started counts as done; the next value counts on from where it stopped.
      if (start !== null) counted.current = true;
    };
  }, [canCount, seen, value, delay, duration, decimalPlaces]);

  return (
    <span className={['inline-block tabular-nums', className].filter(Boolean).join(' ')} {...props}>
      <span aria-hidden={canCount ? true : undefined} ref={ref} />
      {canCount && <span className="sr-only">{format(value, decimalPlaces)}</span>}
    </span>
  );
}
