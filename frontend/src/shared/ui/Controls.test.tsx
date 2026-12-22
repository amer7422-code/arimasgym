// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button, CheckboxField, SelectField, StatusBadge, TextAreaField, TextField } from './Controls';

describe('shared token-based controls', () => {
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

  it('renders semantic button variants and prevents duplicate activation while loading', () => {
    const onClick = vi.fn();
    act(() => root.render(
      <>
        <Button onClick={onClick} variant="secondary">Cancel</Button>
        <Button loading onClick={onClick}>Save</Button>
      </>,
    ));

    const [secondary, loading] = Array.from(container.querySelectorAll('button'));
    expect(secondary?.type).toBe('button');
    expect(secondary?.className).toContain('bg-surface');
    expect(loading?.disabled).toBe(true);
    expect(loading?.getAttribute('aria-busy')).toBe('true');
    expect(loading?.textContent).toContain('Save');

    act(() => loading?.click());
    expect(onClick).not.toHaveBeenCalled();
  });

  it('associates a text field label, help text and validation error', () => {
    act(() => root.render(
      <TextField label="Member name" required helpText="Use the official name" error="Name is required" />,
    ));

    const input = container.querySelector('input');
    const label = container.querySelector('label');
    expect(input?.id).toBeTruthy();
    expect(label?.htmlFor).toBe(input?.id);
    expect(input?.required).toBe(true);
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(input?.getAttribute('aria-describedby')).toContain('help');
    expect(input?.getAttribute('aria-describedby')).toContain('error');
    expect(container.textContent).toContain('Use the official name');
    expect(container.textContent).toContain('Name is required');
  });

  it('provides an accessible label and error association for native select controls', () => {
    act(() => root.render(
      <SelectField label="Branch" error="Choose a branch">
        <option value="">Select…</option>
        <option value="north">North</option>
      </SelectField>,
    ));

    const select = container.querySelector('select');
    expect(container.querySelector('label')?.htmlFor).toBe(select?.id);
    expect(select?.getAttribute('aria-invalid')).toBe('true');
    expect(select?.getAttribute('aria-describedby')).toContain('error');
    expect(select?.querySelectorAll('option')).toHaveLength(2);
  });

  it('keeps textarea labels, help and errors associated', () => {
    act(() => root.render(
      <TextAreaField id="member-notes" label="Notes" helpText="Optional details" error="Keep it brief" rows={4} />,
    ));

    const field = container.querySelector('textarea');
    expect(field?.id).toBe('member-notes');
    expect(field?.rows).toBe(4);
    expect(field?.getAttribute('aria-invalid')).toBe('true');
    expect(field?.getAttribute('aria-describedby')).toContain('member-notes-help');
    expect(field?.getAttribute('aria-describedby')).toContain('member-notes-error');
    expect(container.querySelector('label')?.htmlFor).toBe('member-notes');
  });

  it('associates checkbox labels and validation feedback', () => {
    act(() => root.render(
      <CheckboxField id="terms" label="Accept terms" required helpText="Review the terms" error="Acceptance is required" />,
    ));

    const field = container.querySelector('input[type="checkbox"]');
    expect(field?.id).toBe('terms');
    expect((field as HTMLInputElement | null)?.required).toBe(true);
    expect(field?.getAttribute('aria-invalid')).toBe('true');
    expect(field?.getAttribute('aria-describedby')).toContain('terms-help');
    expect(field?.getAttribute('aria-describedby')).toContain('terms-error');
    expect(container.querySelector('label')?.htmlFor).toBe('terms');
  });

  it('keeps a visible status label for every semantic tone', () => {
    act(() => root.render(
      <>
        <StatusBadge tone="success">Active</StatusBadge>
        <StatusBadge tone="warning">Pending</StatusBadge>
        <StatusBadge tone="danger">Expired</StatusBadge>
        <StatusBadge tone="info">Information</StatusBadge>
      </>,
    ));

    const badges = Array.from(container.querySelectorAll('span'));
    expect(badges.map((badge) => badge.textContent)).toEqual(['Active', 'Pending', 'Expired', 'Information']);
    expect(badges[0]?.className).toContain('bg-success-subtle');
    expect(badges[2]?.className).toContain('bg-danger-subtle');
  });
});
