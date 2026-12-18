// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BlurFade } from './BlurFade';
import { BorderBeam } from './BorderBeam';
import { NumberTicker } from './NumberTicker';

describe('Magic UI effects', () => {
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

  it('shows the final number straight away when counting is off', () => {
    act(() => root.render(<NumberTicker active={false} value={1234} />));
    expect(container.textContent).toBe('1,234');
  });

  it('falls back to the final number when the browser cannot watch the screen', () => {
    // jsdom has no IntersectionObserver, like a very old browser.
    act(() => root.render(<NumberTicker active value={42} />));
    expect(container.textContent).toBe('42');
  });

  it('renders the content still when the soft entrance is off', () => {
    act(() => root.render(<BlurFade active={false} className="h-full"><p>Card</p></BlurFade>));
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toBe('h-full');
    expect(wrapper.getAttribute('style')).toBeNull();
    expect(container.textContent).toBe('Card');
  });

  it('never leaves content hidden when the browser cannot watch the screen', () => {
    act(() => root.render(<BlurFade active delay={0.1}><p>Card</p></BlurFade>));
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toBe('magic-blur-fade');
    expect(wrapper.dataset.visible).toBe('true');
    expect(wrapper.style.getPropertyValue('--blur-fade-delay')).toBe('140ms');
  });

  it('draws the glowing border only when it is on, hidden from screen readers', () => {
    act(() => root.render(<BorderBeam active={false} />));
    expect(container.querySelector('[data-testid="border-beam"]')).toBeNull();
    act(() => root.render(<BorderBeam active />));
    expect(container.querySelector('[data-testid="border-beam"]')?.getAttribute('aria-hidden')).toBe('true');
  });
});
