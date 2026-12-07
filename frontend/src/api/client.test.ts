import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  clearSessionTokens,
  getRefreshToken,
  setUnauthorizedHandler,
} from './client';

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('same-origin API client', () => {
  beforeEach(() => {
    clearSessionTokens();
    setUnauthorizedHandler(null);
    vi.unstubAllGlobals();
  });

  it('refreshes an expired access token once and retries the original request', async () => {
    let memberRequests = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/auth/refresh') {
        return jsonResponse({ accessToken: 'fresh-access', refreshToken: 'rotated-refresh' });
      }
      if (url === '/members') {
        memberRequests += 1;
        if (memberRequests === 1) return jsonResponse({ message: 'expired' }, 401);
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fresh-access');
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ message: 'unexpected request' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.setItem('arimas.refresh', 'old-refresh');

    const result = await apiRequest<{ items: unknown[] }>('/members');

    expect(result.items).toEqual([]);
    expect(memberRequests).toBe(2);
    expect(getRefreshToken()).toBe('rotated-refresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('clears the session and notifies the application when refresh is rejected', async () => {
    const unauthorized = vi.fn();
    setUnauthorizedHandler(unauthorized);
    const fetchMock = vi.fn(async () => jsonResponse({ message: 'unauthorized' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.setItem('arimas.refresh', 'invalid-refresh');
    sessionStorage.setItem('arimas.branch', 'branch-1');

    await expect(apiRequest('/members')).rejects.toMatchObject({ status: 401 });

    expect(unauthorized).toHaveBeenCalledOnce();
    expect(getRefreshToken()).toBeNull();
    expect(sessionStorage.getItem('arimas.branch')).toBeNull();
  });

  it('does not refresh or retry public authentication requests', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: 'bad credentials' }, 401));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/auth/staff/login', {
      method: 'POST',
      body: { login: 'staff', password: 'wrong' },
      authenticated: false,
    })).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledOnce();
  });
});