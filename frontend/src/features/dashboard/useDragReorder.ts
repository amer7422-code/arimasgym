import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** Moves `id` into the slot `target` holds now; the items between them shift by one. */
export function reorder<T>(order: readonly T[], id: T, target: T): T[] {
  const from = order.indexOf(id);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return [...order];
  const next = order.filter((item) => item !== id);
  next.splice(to, 0, id);
  return next;
}

/** Moves `id` one place earlier (-1) or later (+1); returns the same array when it is already at that end. */
export function shift<T>(order: readonly T[], id: T, delta: -1 | 1): readonly T[] {
  const target = order[order.indexOf(id) + delta];
  return target === undefined || order.indexOf(id) < 0 ? order : reorder(order, id, target);
}

/** Arrow keys move the item; in right-to-left screens the left arrow means "later". */
export function keyDelta(key: string, rtl: boolean): -1 | 1 | 0 {
  if (key === 'ArrowUp') return -1;
  if (key === 'ArrowDown') return 1;
  if (key === 'ArrowLeft') return rtl ? 1 : -1;
  if (key === 'ArrowRight') return rtl ? -1 : 1;
  return 0;
}

type Options<T extends string> = { group: string; order: readonly T[]; onReorder: (next: T[]) => void };

export type ReorderHandleProps = {
  'data-reorder-handle': string;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onLostPointerCapture: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};

/**
 * DASH-DND-01 (owner, 22 Dec): "زرّ تخصيص الداشبورت تظهر ال 6 نقاط عند الضغط علية فقط ومنها يمكن السحب و الإفلات".
 * Pointer events, not HTML drag and drop, so the six-dot handle works with a mouse, a finger and a pen alike. The item
 * moves live as the pointer passes over another item of the same group, and the page scrolls near the screen edges.
 * A focused handle also moves its item with the arrow keys, which replaces the old up and down buttons.
 */
export function useDragReorder<T extends string>({ group, order, onReorder }: Options<T>) {
  const [dragging, setDragging] = useState<T | null>(null);
  const latest = useRef({ order, onReorder });
  latest.current = { order, onReorder };
  const active = useRef<T | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  // The last item we swapped with: a tall neighbour stays under the pointer after the swap and must not swap back.
  const lastSwap = useRef<T | null>(null);

  const moveOver = useCallback((id: T, x: number, y: number) => {
    const element = document.elementFromPoint?.(x, y)?.closest<HTMLElement>(`[data-reorder-group="${group}"]`);
    const target = element?.dataset.reorderId as T | undefined;
    if (!target) return;
    if (target === id) {
      lastSwap.current = null;
      return;
    }
    const { order: current, onReorder: commit } = latest.current;
    if (target === lastSwap.current || !current.includes(target)) return;
    lastSwap.current = target;
    commit(reorder(current, id, target));
  }, [group]);

  useEffect(() => {
    if (!dragging) return undefined;
    let frame = 0;
    const tick = () => {
      const at = pointer.current;
      if (at) {
        const edge = 72;
        const speed = at.y < edge ? -Math.ceil((edge - at.y) / 6) : at.y > window.innerHeight - edge ? Math.ceil((at.y - window.innerHeight + edge) / 6) : 0;
        if (speed) {
          window.scrollBy(0, speed);
          moveOver(dragging, at.x, at.y);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [dragging, moveOver]);

  const end = useCallback(() => {
    active.current = null;
    pointer.current = null;
    lastSwap.current = null;
    setDragging(null);
  }, []);

  function handleProps(id: T): ReorderHandleProps {
    return {
      'data-reorder-handle': id,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId);
        } catch {
          // A pointer the browser no longer tracks cannot be captured; the drag still follows the handle's events.
        }
        active.current = id;
        lastSwap.current = null;
        pointer.current = { x: event.clientX, y: event.clientY };
        setDragging(id);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (active.current !== id) return;
        pointer.current = { x: event.clientX, y: event.clientY };
        moveOver(id, event.clientX, event.clientY);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const rtl = event.currentTarget.closest('[dir]')?.getAttribute('dir') === 'rtl';
        const delta = keyDelta(event.key, rtl);
        if (!delta) return;
        event.preventDefault();
        const { order: current, onReorder: commit } = latest.current;
        const next = shift(current, id, delta);
        if (next === current) return;
        commit([...next]);
        // The list re-renders in its new order; keep the keyboard on the handle that was moved.
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-reorder-group="${group}"][data-reorder-id="${id}"] [data-reorder-handle="${id}"]`)?.focus());
      },
    };
  }

  function itemProps(id: T) {
    return { 'data-reorder-group': group, 'data-reorder-id': id, 'data-dragging': dragging === id ? 'true' : undefined };
  }

  return { dragging, handleProps, itemProps };
}
