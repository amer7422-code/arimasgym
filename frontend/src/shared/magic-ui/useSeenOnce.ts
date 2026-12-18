import { useEffect, useState, type RefObject } from 'react';

/** True once the element has been on screen. Without IntersectionObserver (very old browsers, tests) it is true at
 * once, so content never stays hidden. */
export function useSeenOnce(ref: RefObject<Element | null>, enabled: boolean, rootMargin = '-50px'): boolean {
  const observable = typeof IntersectionObserver !== 'undefined';
  const [seen, setSeen] = useState(!observable);

  useEffect(() => {
    if (!enabled || seen || !observable || !ref.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    }, { rootMargin });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [enabled, seen, observable, ref, rootMargin]);

  return seen;
}
