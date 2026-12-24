import { afterEach, describe, expect, it, vi } from 'vitest';
import { rootFontSize, startDeviceDetails } from './deviceDetails';

let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  stop = null;
  document.body.innerHTML = '';
  document.documentElement.style.fontSize = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function clipped(text: string, scrollWidth: number): HTMLElement {
  const element = document.createElement('p');
  element.className = 'truncate';
  element.textContent = text;
  Object.defineProperty(element, 'clientWidth', { value: 100 });
  Object.defineProperty(element, 'scrollWidth', { value: scrollWidth, configurable: true });
  document.body.append(element);
  return element;
}
const pointAt = (element: Element) => element.dispatchEvent(new Event('pointerover', { bubbles: true }));

describe('device details (APPLE-02)', () => {
  it('keeps the designed size on a device nobody changed, and grows with the text size a person chose', () => {
    expect(rootFontSize(17)).toBe(16);
    expect(rootFontSize(19)).toBeCloseTo(17.88, 2);
    expect(rootFontSize(21)).toBeGreaterThan(rootFontSize(19));
  });

  it('never goes below the designed size or past what the layout holds', () => {
    expect(rootFontSize(14)).toBe(16);
    expect(rootFontSize(53)).toBe(21);
    expect(rootFontSize(Number.NaN)).toBe(16);
  });

  it("leaves other devices to the browser's own text size", () => {
    vi.stubGlobal('CSS', { supports: () => false });
    stop = startDeviceDetails();
    expect(document.documentElement.style.fontSize).toBe('');
  });

  it('measures the device again when the person comes back from its settings', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const measured = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ fontSize: '17px' } as CSSStyleDeclaration);
    stop = startDeviceDetails();
    expect(document.documentElement.style.fontSize).toBe('');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    measured.mockReturnValue({ fontSize: '21px' } as CSSStyleDeclaration);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(Number.parseFloat(document.documentElement.style.fontSize)).toBeCloseTo(19.76, 1);
    // The measuring word does not stay on the page.
    expect(document.body.childElementCount).toBe(0);
  });

  it('shows a cut name in full under the pointer, and leaves a whole one alone', () => {
    stop = startDeviceDetails();
    const cut = clipped('عبد الرحمن محمد عبد العزيز', 240);
    const whole = clipped('سارة', 60);
    pointAt(cut);
    pointAt(whole);
    expect(cut.title).toBe('عبد الرحمن محمد عبد العزيز');
    expect(whole.hasAttribute('title')).toBe(false);
  });

  it('takes its own title back once the name fits, and never touches a title a screen wrote', () => {
    stop = startDeviceDetails();
    const cut = clipped('عبد الرحمن محمد', 240);
    pointAt(cut);
    Object.defineProperty(cut, 'scrollWidth', { value: 90 });
    pointAt(cut);
    expect(cut.hasAttribute('title')).toBe(false);
    const own = clipped('INV-KRT1-000001', 240);
    own.title = 'رقم الفاتورة';
    pointAt(own);
    expect(own.title).toBe('رقم الفاتورة');
  });
});
