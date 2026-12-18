import { notifyPermissionDenied } from '../shared/permissionEvents';
import { reportNetworkFailure, reportNetworkSuccess } from '../shared/liveSync/syncStore';

// Status 0 marks "no answer from the server": the request may not have been done.
export const NO_CONNECTION_STATUS = 0;

function offlineMessage(): string {
  const arabic = typeof document === 'undefined' || document.documentElement.lang !== 'en';
  return arabic
    ? 'لا يوجد اتصال بالخادم الآن. ستُحدَّث البيانات تلقائياً عند عودة الاتصال.'
    : 'No connection to the server right now. Data will update automatically when it returns.';
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  authenticated?: boolean;
  retryOnUnauthorized?: boolean;
  headers?: Record<string, string>;
};

type TokenPair = {
  accessToken: string;
  refreshToken: string;
};

const REFRESH_KEY = 'arimas.refresh';
const BRANCH_KEY = 'arimas.branch';

let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_KEY);
}

export function setSessionTokens(tokens: TokenPair): void {
  accessToken = tokens.accessToken;
  sessionStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

export function clearSessionTokens(): void {
  accessToken = null;
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(BRANCH_KEY);
  localStorage.removeItem(BRANCH_KEY);
}

export async function refreshSession(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) {
        clearSessionTokens();
        return false;
      }
      const tokens = await response.json() as TokenPair;
      setSessionTokens(tokens);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function send<T>(path: string, options: RequestOptions, retry: boolean): Promise<T> {
  const authenticated = options.authenticated !== false;
  const headers = new Headers({ Accept: 'application/json' });
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (authenticated && accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    // LIVE-SYNC-01: the request never reached the server. The connection bar shows, the screens keep what
    // they have, and they fetch again once the server answers. A change is not retried here: its screen
    // decides (money and registration requests keep their Idempotency-Key for that).
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    reportNetworkFailure();
    throw new ApiError(offlineMessage(), 0);
  }
  reportNetworkSuccess();

  if (response.status === 401 && authenticated && retry && await refreshSession()) {
    return send<T>(path, options, false);
  }

  if (response.status === 401 && authenticated) {
    clearSessionTokens();
    unauthorizedHandler?.();
  }

  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try {
      data = JSON.parse(raw) as unknown;
    } catch {
      data = raw;
    }
  }

  // A refused change (not a background read, which screens handle themselves) shows the one permission note.
  if (response.status === 403 && authenticated && (options.method ?? 'GET') !== 'GET') notifyPermissionDenied();

  if (!response.ok) {
    const payload = typeof data === 'object' && data !== null && 'message' in data
      ? (data as { message?: unknown }).message
      : null;
    const message = Array.isArray(payload)
      ? payload.join('، ')
      : typeof payload === 'string'
        ? payload
        : response.statusText || 'تعذر تنفيذ الطلب';
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return send<T>(path, options, options.retryOnUnauthorized !== false);
}

export const branchStorageKey = BRANCH_KEY;