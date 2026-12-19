// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Modal from './Modal';

describe('shared modal accessibility', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('labels the dialog with its visible heading and moves focus into it', () => {
    act(() => root.render(
      <>
        <button id="opener" type="button">Open dialog</button>
        <Modal closeLabel="Close" onClose={vi.fn()} title="Edit member">
          <button type="button">Save</button>
        </Modal>
      </>,
    ));

    const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
    const heading = dialog.querySelector('h2');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(heading?.textContent).toBe('Edit member');
    expect(document.activeElement).toBe(dialog);
  });

  it('keeps Tab and Shift+Tab inside the dialog', () => {
    act(() => root.render(
      <>
        <button type="button">Outside</button>
        <Modal closeLabel="Close" onClose={vi.fn()} title="Edit member">
          <button type="button">First action</button>
          <button type="button">Last action</button>
        </Modal>
      </>,
    ));

    const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
    const buttons = Array.from(dialog.querySelectorAll('button'));
    const [close, first, last] = buttons;

    act(() => last?.focus());
    act(() => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));
    expect(document.activeElement).toBe(close);

    act(() => close?.focus());
    act(() => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })));
    expect(document.activeElement).toBe(last);

    act(() => first?.focus());
    act(() => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })));
    expect(document.activeElement).toBe(last);
  });

  it('closes on Escape and restores focus to the opener after unmount', () => {
    const onClose = vi.fn();
    act(() => root.render(
      <>
        <button id="opener" type="button">Open dialog</button>
        <Modal closeLabel="Close" onClose={onClose} title="Edit member">
          <button type="button">Save</button>
        </Modal>
      </>,
    ));

    const opener = container.querySelector('#opener') as HTMLButtonElement;
    act(() => opener.focus());
    // Re-rendering the same tree preserves the modal; Escape is handled at document level.
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(onClose).toHaveBeenCalledOnce();

    act(() => root.render(<button id="opener" type="button">Open dialog</button>));
    expect(document.activeElement).toBe(container.querySelector('#opener'));
  });
});
