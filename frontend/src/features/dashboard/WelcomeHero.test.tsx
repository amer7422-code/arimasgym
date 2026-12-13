import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WelcomeHero from './WelcomeHero';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

type HeroProps = Parameters<typeof WelcomeHero>[0];

function renderHero(props: Partial<HeroProps> = {}) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(
    <WelcomeHero branchLabel="الفرع النشط: الخرطوم" dateLabel="2026-12-14" greeting="مرحبًا، أحمد" isArabic {...props} />,
  ));
  return container;
}

function button(view: HTMLElement, label: string) {
  const found = view.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    ?? Array.from(view.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label);
  if (!found) throw new Error(`Button not found: ${label}`);
  return found;
}

function click(element: HTMLElement) {
  act(() => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

const visibleHeadline = (view: HTMLElement) => view.querySelector('[role="group"][aria-hidden="false"] h2')?.textContent;

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.useRealTimers();
});

describe('dashboard welcome hero', () => {
  it('keeps the greeting as the page heading and shows the branch and date', () => {
    const view = renderHero();
    expect(view.querySelector('h1')?.textContent).toBe('مرحبًا، أحمد');
    expect(view.textContent).toContain('الفرع النشط: الخرطوم');
    expect(view.textContent).toContain('2026-12-14');
    expect(visibleHeadline(view)).toBe('القهوة أولاً، وبعدها ننجز كل شيء');
    expect(view.querySelectorAll('svg text')).toHaveLength(0);
  });

  it('rotates to the next message after the interval and stops when paused', () => {
    vi.useFakeTimers();
    const view = renderHero({ intervalMs: 1000 });

    act(() => vi.advanceTimersByTime(1000));
    expect(visibleHeadline(view)).toBe('العمل الجماعي يحقق البطولات');

    click(button(view, 'إيقاف التبديل التلقائي'));
    act(() => vi.advanceTimersByTime(3000));
    expect(visibleHeadline(view)).toBe('العمل الجماعي يحقق البطولات');
    expect(button(view, 'تشغيل التبديل التلقائي')).toBeTruthy();
  });

  it('switches to the chosen message when an indicator is pressed', () => {
    const view = renderHero();
    click(button(view, 'الرسالة 3 من 9'));
    expect(button(view, 'الرسالة 3 من 9').getAttribute('aria-current')).toBe('true');
    expect(visibleHeadline(view)).toBe('الحديد لا يكذب أبداً');
  });

  it('shows the customize toggle only when it is provided', () => {
    const onToggle = vi.fn();
    const withoutToggle = renderHero();
    expect(Array.from(withoutToggle.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'تخصيص الداشبورد')).toBe(false);
    act(() => root?.unmount());
    container?.remove();

    const view = renderHero({ customize: { label: 'تخصيص الداشبورد', expanded: false, onToggle } });
    const toggle = button(view, 'تخصيص الداشبورد');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('renders English messages left to right in the progress indicator', () => {
    const view = renderHero({ isArabic: false, greeting: 'Welcome, Ahmed' });
    expect(view.querySelector('section')?.getAttribute('aria-label')).toBe('Welcome messages');
    expect(visibleHeadline(view)).toBe('Coffee first, then we get everything done');
    expect(view.querySelector('.welcome-hero-progress')?.getAttribute('x')).toBe('0');
  });
});
