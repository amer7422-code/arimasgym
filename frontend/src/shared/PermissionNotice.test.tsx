import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardedAction, NoPermission, PERMISSION_NOTICE_MS, PermissionNoticeHost } from './PermissionNotice';
import { notifyPermissionDenied, resetPermissionNotices } from './permissionEvents';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('permission note', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    resetPermissionNotices();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('shows the one message when asked, then hides it by itself', () => {
    act(() => root.render(<PermissionNoticeHost isArabic />));
    expect(container.textContent).toBe('');
    act(() => { notifyPermissionDenied(); });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('ليس لديك الصلاحية، راجع مدير فرعك.');
    act(() => { vi.advanceTimersByTime(PERMISSION_NOTICE_MS + 10); });
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('closes on its button, and speaks English when the app does', () => {
    act(() => root.render(<PermissionNoticeHost isArabic={false} />));
    act(() => { notifyPermissionDenied(); });
    expect(container.textContent).toContain("You don't have permission. Please check with your branch manager.");
    act(() => (container.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows several refusals in a row once', () => {
    expect(notifyPermissionDenied(10_000)).toBe(true);
    expect(notifyPermissionDenied(10_500)).toBe(false);
    expect(notifyPermissionDenied(12_000)).toBe(true);
  });

  it('runs a guarded action only when allowed, and otherwise shows the note', () => {
    const action = vi.fn();
    const shown = vi.fn();
    window.addEventListener('arimas:permission-denied', shown);
    guardedAction(true, action)('click');
    guardedAction(false, action)('click');
    window.removeEventListener('arimas:permission-denied', shown);
    expect(action).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it('shows the same message inside a page', () => {
    act(() => root.render(<NoPermission isArabic />));
    expect(container.querySelector('[role="note"]')?.textContent).toBe('ليس لديك الصلاحية، راجع مدير فرعك.');
  });
});
