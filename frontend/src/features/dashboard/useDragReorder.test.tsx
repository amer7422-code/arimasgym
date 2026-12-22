// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { keyDelta, reorder, shift, useDragReorder } from './useDragReorder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function List({ initial }: { initial: string[] }) {
  const [order, setOrder] = useState(initial);
  const drag = useDragReorder({ group: 'test', order, onReorder: setOrder });
  return (
    <div dir="rtl">
      {order.map((id) => (
        <div key={id} {...drag.itemProps(id)}>
          <button aria-label={`move ${id}`} type="button" {...drag.handleProps(id)}>{id}</button>
        </div>
      ))}
    </div>
  );
}

const rendered = () => [...(container?.querySelectorAll('[data-reorder-id]') ?? [])].map((item) => item.getAttribute('data-reorder-id'));

describe('DASH-DND-01 drag reorder', () => {
  it('moves an item into the slot of the item it is dropped on', () => {
    expect(reorder(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(reorder(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(reorder(['a', 'b', 'c'], 'b', 'b')).toEqual(['a', 'b', 'c']);
    expect(reorder(['a', 'b'], 'a', 'z')).toEqual(['a', 'b']);
  });

  it('shifts one place and stays put at either end', () => {
    const order = ['a', 'b', 'c'];
    expect(shift(order, 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(shift(order, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(shift(order, 'a', -1)).toBe(order);
    expect(shift(order, 'c', 1)).toBe(order);
  });

  it('reads the arrow keys in the direction of the screen', () => {
    expect(keyDelta('ArrowUp', true)).toBe(-1);
    expect(keyDelta('ArrowDown', true)).toBe(1);
    expect(keyDelta('ArrowLeft', true)).toBe(1);
    expect(keyDelta('ArrowRight', true)).toBe(-1);
    expect(keyDelta('ArrowLeft', false)).toBe(-1);
    expect(keyDelta('Enter', true)).toBe(0);
  });

  it('moves the item from its six-dot handle with the keyboard and marks the dragged item', async () => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<List initial={['attendance', 'summary', 'quick']} />));

    const handle = container.querySelector('[data-reorder-handle="attendance"]') as HTMLButtonElement;
    await act(async () => { handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(rendered()).toEqual(['summary', 'attendance', 'quick']);

    // In a right-to-left screen the left arrow moves the item later.
    const moved = container.querySelector('[data-reorder-handle="attendance"]') as HTMLButtonElement;
    await act(async () => { moved.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
    expect(rendered()).toEqual(['summary', 'quick', 'attendance']);

    const quick = container.querySelector('[data-reorder-handle="quick"]') as HTMLButtonElement;
    await act(async () => { quick.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 400 })); });
    expect(container.querySelector('[data-reorder-id="quick"]')?.getAttribute('data-dragging')).toBe('true');
    await act(async () => { quick.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); });
    expect(container.querySelector('[data-reorder-id="quick"]')?.getAttribute('data-dragging')).toBeNull();
  });
});
