// A money or registration request whose answer never arrived may still have been done by the server.
// Its Idempotency-Key is kept per staff member and branch, so another employee never inherits the request.
// Registration callers keep only a hash and a redacted restore form; sale callers may explicitly keep a non-PII body.

export type PendingRequest<T, R = unknown> = { key: string; signature: string; body?: T; restore?: R; savedAt: number };

const PREFIX = 'arimas.pending.';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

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

export function claimPendingFor(userId: string): void {
  const store = storage();
  if (!store) return;
  if (store.getItem(OWNER_KEY) !== userId) {
    clearAllPending();
    store.setItem(OWNER_KEY, userId);
  }
}

export function isDefiniteRefusal(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500 && status !== 409 && status !== 408 && status !== 429;
}
