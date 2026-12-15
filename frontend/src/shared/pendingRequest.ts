// A money or registration request whose answer never arrived may still have been done by the server.
// Its Idempotency-Key and body are kept in the browser, so a retry after a page reload sends the same
// key and gets the first result back instead of a second sale or a "member exists" error.

// restore: what the screen needs to show the request again (the wizard's form), when the body alone is not enough.
export type PendingRequest<T, R = unknown> = { key: string; signature: string; body: T; restore?: R; savedAt: number };

const PREFIX = 'arimas.pending.';
// The server keeps idempotency results longer than this; older entries are dropped.
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function loadPending<T, R = unknown>(scope: string, now = Date.now()): PendingRequest<T, R> | null {
  const store = storage();
  const raw = store?.getItem(PREFIX + scope);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PendingRequest<T, R>;
    if (typeof value.key !== 'string' || typeof value.signature !== 'string' || now - value.savedAt > MAX_AGE_MS) {
      store?.removeItem(PREFIX + scope);
      return null;
    }
    return value;
  } catch {
    store?.removeItem(PREFIX + scope);
    return null;
  }
}

// The key for this body: the kept one when the body is the same, otherwise a new one, saved before sending.
type KeyOptions<R> = { restore?: R; newKey?: () => string; now?: number };

export function pendingKeyFor<T, R = unknown>(scope: string, body: T, options: KeyOptions<R> = {}): string {
  const now = options.now ?? Date.now();
  const signature = JSON.stringify(body);
  const kept = loadPending<T, R>(scope, now);
  const same = kept !== null && kept.signature === signature;
  const key = same ? kept.key : (options.newKey ?? (() => crypto.randomUUID()))();
  storage()?.setItem(PREFIX + scope, JSON.stringify({ key, signature, body, restore: options.restore, savedAt: same ? kept.savedAt : now }));
  return key;
}

export function clearPending(scope: string): void {
  storage()?.removeItem(PREFIX + scope);
}

// A clear answer from the server (a refusal) means nothing was done, so the kept key can go.
// No answer, a server error or "still in progress" keeps it.
export function isDefiniteRefusal(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500 && status !== 409 && status !== 408 && status !== 429;
}
