import { useLayoutEffect, useRef } from 'react';
import { useLiveSync } from './liveSyncPreference';
import { between } from './liveNumber';
import { reducedMotion } from './layoutMotion';

// UI-MOTION-02: a displayed figure that counts from its old value to its new one when the data updates
// (Settings: "Counting numbers"), instead of jumping. The first value shows at once, and a value with no
// number in it, or different text around it, simply changes.

export const COUNT_MS = 700;

export function AnimatedValue({ value, className }: { value: string | number; className?: string }) {
  const text = String(value);
  const { liveNumbers } = useLiveSync();
  // The counting text is written only here, never by React, so React never holds a stale text node.
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<string | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const from = shown.current;
    shown.current = text;
    const canCount = from !== null && from !== text && liveNumbers && !reducedMotion() && typeof requestAnimationFrame === 'function';
    if (!canCount || between(from, text, 0) === null) {
      element.textContent = text;
      return undefined;
    }
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const progress = Math.min(1, (now - start) / COUNT_MS);
      element.textContent = progress >= 1 ? text : between(from, text, progress) ?? text;
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      element.textContent = text;
    };
  }, [text, liveNumbers]);

  // One element holding the text, so the figure is found once on the page (by people and by tests); it
  // holds the final value except during the short count.
  return <span className={className} ref={ref} />;
}
