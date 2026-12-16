// A money or registration request whose answer never arrived may still have been done by the server.
// Its Idempotency-Key is kept in the browser, so a retry after a page reload sends the same key and gets
// the first result back instead of a second sale or a "member exists" error.
//
// Privacy: callers put the staff member's id in the scope, so one person never sees another's kept request;
// every kept request is removed at logout; the body is stored only when the caller asks (a sale's plan and
// price). The signature is a hash, so an identity number or a guardian's phone is never stored through it.

export type PendingRequest<T, R = unknown> = { key: string; signature: string; body?: T; restore?: R; savedAt: number };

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

// Two FNV-1a passes with different seeds plus the length: enough to tell "same request" from "changed request".
function fnv(text: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function signatureOf(body: unknown): string {
  const text = JSON.stringify(body) ?? '';
  return `${fnv(text, 0x811c9dc5)}${fnv(text, 0x050c5d1f)}${text.length.toString(16)}`;
}

// The scope of one staff member's request: nothing is kept when nobody is signed in.
export function staffScope(userId: string | undefined, scope: string): string | null {
  return userId ? `${userId}.${scope}` : null;
}

export function loadPending<T, R = unknown>(scope: string | null, now = Date.now()): PendingRequest<T, R> | null {
  if (!scope) return null;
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

type KeyOptions<R> = { keepBody?: boolean; restore?: R; newKey?: () => string; now?: number };

// The key for this body: the kept one when the body is the same, otherwise a new one, saved before sending.
// Without a scope (nobody signed in) a fresh key is used and nothing is kept.
export function pendingKeyFor<T, R = unknown>(scope: string | null, body: T, options: KeyOptions<R> = {}): string {
  const newKey = options.newKey ?? (() => crypto.randomUUID());
  if (!scope) return newKey();
  const now = options.now ?? Date.now();
  const signature = signatureOf(body);
  const kept = loadPending<T, R>(scope, now);
  const same = kept !== null && kept.signature === signature;
  const key = same ? kept.key : newKey();
  const entry: PendingRequest<T, R> = { key, signature, savedAt: same ? kept.savedAt : now };
  if (options.keepBody) entry.body = body;
  if (options.restore !== undefined) entry.restore = options.restore;
  storage()?.setItem(PREFIX + scope, JSON.stringify(entry));
  return key;
}

export function isSameRequest(pending: PendingRequest<unknown, unknown> | null, body: unknown): boolean {
  return pending !== null && pending.signature === signatureOf(body);
}

export function clearPending(scope: string | null): void {
  if (scope) storage()?.removeItem(PREFIX + scope);
}

// Logout, an ended session and a different person signing in remove every kept request.
export function clearAllPending(): void {
  const store = storage();
  if (!store) return;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
}

const OWNER_KEY = 'arimas.pending-owner';

// Called when someone signs in: a different person than the last one gets a browser with no kept requests.
export function claimPendingFor(userId: string): void {
  const store = storage();
  if (!store) return;
  if (store.getItem(OWNER_KEY) !== userId) {
    clearAllPending();
    store.setItem(OWNER_KEY, userId);
  }
}

// A clear answer from the server (a refusal) means nothing was done, so the kept key can go.
// No answer, a server error or "still in progress" keeps it.
export function isDefiniteRefusal(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500 && status !== 409 && status !== 408 && status !== 429;
}
