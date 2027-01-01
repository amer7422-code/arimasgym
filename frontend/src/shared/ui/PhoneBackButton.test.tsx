// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhoneBackButton, showFromTop } from './PhoneBackButton';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('SET-PHONE-01 one level at a time', () => {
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
    vi.unstubAllGlobals();
  });

  it('leads back to the list and hides where the list is already beside the page', () => {
    const onClick = vi.fn();
    act(() => root.render(<PhoneBackButton label="كل الأعضاء" onClick={onClick} wideFrom="xl" />));
    const button = container.querySelector('button')!;
    expect(button.textContent).toBe('كل الأعضاء');
    expect(button.className).toContain('xl:hidden');
    act(() => button.click());
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('starts the opened page at its top on a narrow screen only', () => {
    vi.stubGlobal('requestAnimationFrame', (step: FrameRequestCallback) => { step(0); return 0; });
    const element = document.createElement('div');
    element.scrollIntoView = vi.fn();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    showFromTop(element, 'xl');
    expect(element.scrollIntoView).not.toHaveBeenCalled();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    showFromTop(element, 'xl');
    expect(element.scrollIntoView).toHaveBeenCalledOnce();
  });
});
