// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));

import { ApiError } from '../../api/client';
import InviteRatingPage, { ratingProblem, ratingTokenFromHash } from './InviteRatingPage';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => mocks.apiRequest.mockReset());

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<InviteRatingPage token={TOKEN} />));
  return container;
}

// SUB-INVITES-02: the invited guest's rating page.
describe('invite rating page', () => {
  it('reads the token from the link only in its own shape', () => {
    expect(ratingTokenFromHash(`#/rate/${TOKEN}`)).toBe(TOKEN);
    expect(ratingTokenFromHash('#/rate/short')).toBeNull();
    expect(ratingTokenFromHash(`#/members/${TOKEN}`)).toBeNull();
  });

  it('asks for stars before sending, then sends the score and the note once', async () => {
    mocks.apiRequest.mockImplementation(async (_path: string, init?: { method?: string }) => (
      init?.method === 'POST' ? undefined : { gymName: 'ARIMAS GYM', branchName: 'فرع الخرطوم', guestFirstName: 'عمر', rated: false }
    ));
    const view = await render();
    expect(view.textContent).toContain('أهلاً عمر');
    expect(view.textContent).toContain('فرع الخرطوم');
    const send = Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.includes('إرسال التقييم')) as HTMLButtonElement;
    await act(async () => { send.click(); });
    expect(view.textContent).toContain('اختر عدد النجوم أولاً');
    await act(async () => { (view.querySelector('[aria-label="4 من 5"]') as HTMLButtonElement).click(); });
    const note = view.querySelector('textarea[name="comment"]') as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(note, 'مكان نظيف');
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { send.click(); });
    const post = mocks.apiRequest.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe(`/invite-ratings/${TOKEN}`);
    expect(post?.[1].body).toEqual({ score: 4, comment: 'مكان نظيف' });
    expect(view.textContent).toContain('شكراً لتقييمك');
  });

  it('tells an ended link from a wrong one', () => {
    expect(ratingProblem(new ApiError('This rating link has ended', 410))).toBe('ended');
    expect(ratingProblem(new ApiError('Rating link not found', 404))).toBe('invalid');
    expect(ratingProblem(new Error('offline'))).toBe('failed');
  });
});
