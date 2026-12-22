import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import AccentModeSelector, { type AccentMode } from './AccentModeSelector';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

function Harness({ initialMode = 'current', isArabic = false }: { initialMode?: AccentMode; isArabic?: boolean }) {
  const [mode, setMode] = useState<AccentMode>(initialMode);
  return <AccentModeSelector isArabic={isArabic} mode={mode} onChange={setMode} />;
}

function renderSelector(props: { initialMode?: AccentMode; isArabic?: boolean } = {}) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness {...props} />));
  return container;
}

function clickButton(label: string) {
  const button = container?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    ?? Array.from(container?.querySelectorAll('button') ?? []).find((candidate) => candidate.textContent?.trim() === label);
  if (!button) throw new Error(`Button not found: ${label}`);
  act(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('accent mode selector interaction', () => {
  it('starts with the current style selected and switches to functional accents on click', () => {
    const view = renderSelector();
    const current = () => view.querySelector('button[aria-pressed="true"]');

    expect(current()?.textContent?.trim()).toBe('Current style');
    clickButton('Functional accent colors');
    expect(current()?.textContent?.trim()).toBe('Functional accent colors');
    expect(view.querySelector('button[aria-pressed="false"]')?.textContent?.trim()).toBe('Current style');
  });

  it('switches back to the current style when selected', () => {
    const view = renderSelector({ initialMode: 'functional' });
    expect(view.querySelector('button[aria-pressed="true"]')?.textContent?.trim()).toBe('Functional accent colors');

    clickButton('Current style');
    expect(view.querySelector('button[aria-pressed="true"]')?.textContent?.trim()).toBe('Current style');
  });

  it('renders Arabic labels and exposes the selected state accessibly', () => {
    const view = renderSelector({ isArabic: true });
    expect(view.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('اختيار نمط الألوان');
    expect(view.querySelector('button[aria-pressed="true"]')?.textContent?.trim()).toBe('النمط الحالي');

    clickButton('الألوان الوظيفية الهادئة');
    expect(view.querySelector('button[aria-pressed="true"]')?.textContent?.trim()).toBe('الألوان الوظيفية الهادئة');

    clickButton('الزجاج السائل (الافتراضي)');
    expect(view.querySelector('button[aria-pressed="true"]')?.textContent?.trim()).toBe('الزجاج السائل (الافتراضي)');
    expect(view.querySelectorAll('button[aria-pressed="true"]')).toHaveLength(1);
  });
});
