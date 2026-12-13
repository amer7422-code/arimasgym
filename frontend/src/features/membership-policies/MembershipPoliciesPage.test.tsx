// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  auth: {
    hasPermission: vi.fn(),
    branches: [] as { id: string; code: string; name: string }[],
    branchId: null as string | null,
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => mocks.auth,
}));

import MembershipPoliciesPage from './MembershipPoliciesPage';

const policy = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'GENERAL_TERMS',
  name: 'General Membership Terms',
  kind: 'TERMS_AND_CONDITIONS',
  branchId: null,
  status: 'DRAFT',
  currentVersion: 2,
  createdById: '22222222-2222-4222-8222-222222222222',
  createdAt: '2026-12-13T12:00:00.000Z',
  updatedAt: '2026-12-13T12:00:00.000Z',
  current: {
    id: '33333333-3333-4333-8333-333333333333',
    version: 2,
    schemaVersion: 1,
    definition: { title: 'Terms version one', localizedContent: { ar: 'الشروط', en: 'Terms' }, clauses: [{ key: 'renewal', title: 'Renewal terms', body: 'Renewal requires payment.', requiredAcknowledgement: true }] },
    createdById: '22222222-2222-4222-8222-222222222222',
    createdAt: '2026-12-13T12:00:00.000Z',
  },
};

describe('MembershipPoliciesPage', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.auth.hasPermission.mockReturnValue(true);
    mocks.auth.branches = [{ id: '44444444-4444-4444-8444-444444444444', code: 'MAIN', name: 'Main Branch' }];
    mocks.auth.branchId = mocks.auth.branches[0]!.id;
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/membership-policies') return { items: [policy], total: 1, page: 1, pageSize: 50 };
      if (path === `/membership-policies/${policy.id}`) return policy;
      if (path === `/membership-policies/${policy.id}/versions`) return [policy.current, { ...policy.current, id: '55555555-5555-4555-8555-555555555555', version: 1, definition: { title: 'Terms version zero' }, createdAt: '2026-12-12T12:00:00.000Z' }];
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
  });

  it('loads and renders the policy registry and selected version', async () => {
    await act(async () => {
      root.render(<MembershipPoliciesPage isArabic={false} />);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.textContent).toContain('Membership policies');
    expect(document.body.textContent).toContain('General Membership Terms');
    expect(document.body.textContent).toContain('Terms version one');
    expect(mocks.apiRequest).toHaveBeenCalledWith('/membership-policies');
    expect(mocks.apiRequest).toHaveBeenCalledWith(`/membership-policies/${policy.id}`);
    expect(mocks.apiRequest).toHaveBeenCalledWith(`/membership-policies/${policy.id}/versions`);
    expect(document.body.textContent).toContain('Version history');
    expect(document.body.textContent).toContain('Compare versions');
    expect(document.body.textContent).toContain('Terms version zero');
  });

  it('renders structured terms clauses and preserves the acknowledgement setting in the next-version editor', async () => {
    await act(async () => {
      root.render(<MembershipPoliciesPage isArabic={false} />);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.textContent).toContain('Renewal terms');
    expect(document.body.textContent).toContain('Acknowledgement required');
    expect(Array.from(document.querySelectorAll('input')).some((element) => element.value === 'renewal')).toBe(true);
    expect(Array.from(document.querySelectorAll('input')).some((element) => element.value === 'Renewal terms')).toBe(true);
    expect(Array.from(document.querySelectorAll('textarea')).some((element) => element.value === 'Renewal requires payment.')).toBe(true);
    const acknowledgement = Array.from(document.querySelectorAll('select')).find((element) => element.value === 'true');
    expect(acknowledgement).toBeDefined();
  });

  it('does not request policy data when the permission is absent', async () => {
    mocks.auth.hasPermission.mockReturnValue(false);

    await act(async () => {
      root.render(<MembershipPoliciesPage isArabic />);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.textContent).toContain('لا تملك صلاحية إدارة سياسات العضوية.');
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});
