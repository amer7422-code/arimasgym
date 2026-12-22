import { useLayoutEffect, useRef, type RefObject } from 'react';
import { getLiveSync } from './liveSyncPreference';
import { getSyncSnapshot, subscribeSync } from './syncStore';

// UI-MOTION-02: layout motion without an animation library (the app's style-src 'self' policy and the
// design system keep those out). It uses the browser's own Web Animations API (element.animate), which
// moves elements with transform only, so nothing around them shifts and nothing is stored anywhere.
// - startLayoutMotion(): for the whole app, once after sign-in.
//   * Choice highlight: when a tab, period switcher or other choice button changes (aria-pressed,
//     aria-selected or aria-current), a soft highlight slides from the old choice to the new one, like a
//     shared layout transition (Settings: "Sliding tabs and cards").
//   * Reconnect: when the connection returns, rows and cards on screen settle again one after another
//     (Settings: "Reconnect motion").
// - useFlip(): cards and rows that move or change size when their data updates glide from where they
//   were to where they are now (FLIP: first, last, invert, play).
// Everything stops for people who ask their device for reduced motion.

export const MORPH_MS = 380;
export const FLIP_MS = 420;
export const SETTLE_STEP_MS = 60;
// Spring-like settle that ends slightly past the target, as in liveSync.css.
export const SPRING_EASING = 'cubic-bezier(0.22, 1.2, 0.36, 1)';

const CHOICE_ATTRIBUTES = ['aria-pressed', 'aria-selected', 'aria-current'];
const CHOICE_GROUP = '[role="tablist"], [role="group"], [role="radiogroup"], [data-morph-group], nav, fieldset';

export type Box = { left: number; top: number; width: number; height: number };

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function canAnimate(element: Element | null): element is HTMLElement {
  return Boolean(element) && typeof (element as HTMLElement).animate === 'function' && !reducedMotion();
}

export function isChosen(value: string | null): boolean {
  return value !== null && value !== 'false';
}

// The transform that makes a box at `last` look as if it were still at `first`.
export function invert(first: Box, last: Box): { x: number; y: number; scaleX: number; scaleY: number } | null {
  const x = first.left - last.left;
  const y = first.top - last.top;
  const scaleX = last.width > 0 ? first.width / last.width : 1;
  const scaleY = last.height > 0 ? first.height / last.height : 1;
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(scaleX - 1) < 0.01 && Math.abs(scaleY - 1) < 0.01) return null;
  return { x, y, scaleX, scaleY };
}

function box(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

// Pairs the choices that were switched off with the ones switched on in the same group, from one batch of
// attribute changes.
export function pairChoices(records: Pick<MutationRecord, 'target' | 'attributeName' | 'oldValue'>[]): [HTMLElement, HTMLElement][] {
  const lost: HTMLElement[] = [];
  const gained: HTMLElement[] = [];
  for (const record of records) {
    const element = record.target as HTMLElement;
    if (!record.attributeName || typeof element.getAttribute !== 'function') continue;
    const was = isChosen(record.oldValue);
    const now = isChosen(element.getAttribute(record.attributeName));
    if (was && !now) lost.push(element);
    if (!was && now) gained.push(element);
  }
  const pairs: [HTMLElement, HTMLElement][] = [];
  for (const next of gained) {
    const group = next.closest(CHOICE_GROUP) ?? next.parentElement;
    const previous = lost.find((element) => element !== next && group?.contains(element));
    if (previous) pairs.push([previous, next]);
  }
  return pairs;
}

function slideHighlight(from: HTMLElement, to: HTMLElement) {
  if (!canAnimate(to) || !from.isConnected) return;
  const start = box(from);
  const end = box(to);
  const move = invert(start, end);
  if (!move || end.width === 0 || end.height === 0) return;
  const glider = document.createElement('div');
  glider.className = 'morph-glider';
  glider.setAttribute('aria-hidden', 'true');
  glider.style.left = `${end.left}px`;
  glider.style.top = `${end.top}px`;
  glider.style.width = `${end.width}px`;
  glider.style.height = `${end.height}px`;
  glider.style.transformOrigin = 'top left';
  glider.style.borderRadius = getComputedStyle(to).borderRadius || '';
  document.body.appendChild(glider);
  const animation = glider.animate([
    { transform: `translate(${move.x}px, ${move.y}px) scale(${move.scaleX}, ${move.scaleY})`, opacity: 1 },
    { transform: 'none', opacity: 1, offset: 0.75 },
    { transform: 'none', opacity: 0 },
  ], { duration: MORPH_MS, easing: SPRING_EASING });
  const remove = () => glider.remove();
  animation.onfinish = remove;
  animation.oncancel = remove;
}

// Rows and cards settle again, one after another, when the connection returns.
export function settleAfterReconnect(root: ParentNode = document): number {
  if (reducedMotion() || !getLiveSync().reconnectMotion) return 0;
  const items = Array.from(root.querySelectorAll('main tbody > tr, main .cascade-list > *')).slice(0, 24);
  let started = 0;
  items.forEach((element, index) => {
    if (typeof (element as HTMLElement).animate !== 'function') return;
    (element as HTMLElement).animate([
      { transform: 'translate3d(0, 6px, 0) scale(0.985)', filter: 'blur(1.5px)' },
      { transform: 'none', filter: 'none' },
    ], { duration: FLIP_MS, delay: Math.min(index, 11) * SETTLE_STEP_MS, easing: SPRING_EASING, fill: 'backwards' });
    started += 1;
  });
  return started;
}

let running = false;

export function startLayoutMotion(): () => void {
  if (running || typeof window === 'undefined' || typeof MutationObserver === 'undefined') return () => undefined;
  running = true;
  const observer = new MutationObserver((records) => {
    if (!getLiveSync().layoutMorph || reducedMotion()) return;
    for (const [from, to] of pairChoices(records)) slideHighlight(from, to);
  });
  observer.observe(document.body, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: CHOICE_ATTRIBUTES });

  let wasOffline = getSyncSnapshot().offline;
  const unsubscribe = subscribeSync(() => {
    const offline = getSyncSnapshot().offline;
    // Settle after the fresh data has had a frame to render.
    if (wasOffline && !offline) requestAnimationFrame(() => { settleAfterReconnect(); });
    wasOffline = offline;
  });

  return () => {
    observer.disconnect();
    unsubscribe();
    running = false;
  };
}

// FLIP for the children of one container: after each update in which `version` changed, every child that
// moved or changed size glides from its old place to its new one. Children keep their identity between
// updates because React reuses keyed elements, so no ids are needed.
export function useFlip<T extends HTMLElement>(container: RefObject<T | null>, version: unknown): void {
  const previous = useRef(new WeakMap<Element, Box>());

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const children = Array.from(element.children) as HTMLElement[];
    const animate = getLiveSync().layoutMorph && !reducedMotion();
    const next = new WeakMap<Element, Box>();
    // Measured from the container, so scrolling the page between updates is not taken for movement.
    const origin = box(element);
    for (const child of children) {
      const own = box(child);
      const last = { ...own, left: own.left - origin.left, top: own.top - origin.top };
      next.set(child, last);
      const first = previous.current.get(child);
      if (!animate || !first || typeof child.animate !== 'function') continue;
      const move = invert(first, last);
      if (!move) continue;
      child.animate([
        { transform: `translate(${move.x}px, ${move.y}px) scale(${move.scaleX}, ${move.scaleY})`, transformOrigin: 'top left' },
        { transform: 'none', transformOrigin: 'top left' },
      ], { duration: FLIP_MS, easing: SPRING_EASING });
    }
    previous.current = next;
  }, [container, version]);
}
