// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormErrorSummary, FormNotice } from './FormFeedback';

describe('shared form feedback', () => {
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

  it('renders no error summary when the form is valid', () => {
    act(() => root.render(<FormErrorSummary errors={[]} title="Please review" />));
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('lists field errors as links to the corresponding controls', () => {
    act(() => root.render(
      <FormErrorSummary
        errors={[
          { fieldId: 'member-name', label: 'Member name', message: 'Enter a name' },
          { fieldId: 'member-email', label: 'Email', message: 'Enter a valid email' },
        ]}
        title="Please correct these fields"
      />,
    ));

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Please correct these fields');
    expect(container.querySelector('a[href="#member-name"]')?.textContent).toContain('Enter a name');
    expect(container.querySelector('a[href="#member-email"]')).not.toBeNull();
  });

  it.each([
    ['success', 'status'],
    ['info', 'status'],
    ['warning', 'alert'],
    ['error', 'alert'],
  ] as const)('uses the appropriate live region for %s feedback', (tone, role) => {
    act(() => root.render(<FormNotice tone={tone}>Request feedback</FormNotice>));
    expect(container.querySelector(`[role="${role}"]`)?.textContent).toContain('Request feedback');
  });

  it('allows a dismissible notice to be closed', () => {
    const onDismiss = vi.fn();
    act(() => root.render(
      <FormNotice tone="success" onDismiss={onDismiss} dismissLabel="Close message">
        Saved by the screen after API confirmation.
      </FormNotice>,
    ));

    act(() => (container.querySelector('button[aria-label="Close message"]') as HTMLButtonElement).click());
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
