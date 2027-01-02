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
    const reverseFromDialog = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    act(() => dialog.dispatchEvent(reverseFromDialog));
    expect(reverseFromDialog.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(dialog.querySelectorAll('button')[1]);
  });

  it('goes to the first box that needs correcting when a save is refused', async () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => { run(0); return 0; });
    act(() => root.render(
      <Modal closeLabel="Close" onClose={vi.fn()} title="New coupon">
        <form noValidate onSubmit={(event) => event.preventDefault()}>
          <input id="code" />
          <input aria-invalid id="name" />
          <input aria-invalid id="value" />
          <button type="submit">Save</button>
        </form>
      </Modal>,
    ));
    act(() => container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(document.activeElement?.id).toBe('name');
    frame.mockRestore();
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
    const reverseTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    act(() => dialog.dispatchEvent(reverseTab));
    // The browser performs the ordinary move from the first content action to the close button.
    // The focus trap only prevents default when focus is at or outside a dialog boundary.
    expect(reverseTab.defaultPrevented).toBe(false);
  });

  it('closes on Escape and restores focus to the opener after unmount', () => {
    const onClose = vi.fn();
    act(() => root.render(<button id="opener" type="button">Open dialog</button>));
    const opener = container.querySelector('#opener') as HTMLButtonElement;
    act(() => opener.focus());

    act(() => root.render(
      <>
        <button id="opener" type="button">Open dialog</button>
        <Modal closeLabel="Close" onClose={onClose} title="Edit member">
          <button type="button">Save</button>
        </Modal>
      </>,
    ));

    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(onClose).toHaveBeenCalledOnce();

    act(() => root.render(<button id="opener" type="button">Open dialog</button>));
    expect(document.activeElement).toBe(container.querySelector('#opener'));
  });
});
