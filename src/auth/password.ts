import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// scrypt from Node's standard library, so no native dependency.
// Stored format: scrypt$N$r$p$<salt b64>$<hash b64>
//
// Parameters: N=2^14, r=8, p=5. The OWASP Password Storage Cheat Sheet lists this as equivalent to
// N=2^17, r=8, p=1 ("a similar minimal level of defense") while holding 16 MiB per hash instead of
// 128 MiB, so concurrent logins stay safe on small instances and Node's default maxmem (32 MiB) suffices.
// Hashes made with older parameters still verify and are upgraded on the next successful login.
const N = 16384;
const R = 8;
const P = 5;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
export const MIN_PASSWORD_LENGTH = 12;

// Bounds for parameters read back from storage, so a corrupt value cannot exhaust memory or CPU.
const MAX_N = 1 << 17;
const MAX_R = 8;
const MAX_P = 16;

function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keyLength, options, (error, derived) => (error ? reject(error) : resolve(derived)));
  });
}

interface StoredHash {
  n: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

function parseStored(stored: string): StoredHash | null {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  const powerOfTwo = Number.isInteger(n) && n > 1 && (n & (n - 1)) === 0;
  if (!powerOfTwo || n > MAX_N) return null;
  if (!Number.isInteger(r) || r < 1 || r > MAX_R || !Number.isInteger(p) || p < 1 || p > MAX_P) return null;
  const salt = Buffer.from(parts[4], 'base64');
  const hash = Buffer.from(parts[5], 'base64');
  if (salt.length === 0 || hash.length === 0) return null;
  return { n, r, p, salt, hash };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const hash = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return ['scrypt', N, R, P, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseStored(stored);
  if (!parsed) return false;
  const actual = await scrypt(password, parsed.salt, parsed.hash.length, {
    N: parsed.n,
    r: parsed.r,
    p: parsed.p,
    maxmem: 256 * parsed.n * parsed.r + 1024 * 1024,
  });
  return actual.length === parsed.hash.length && timingSafeEqual(actual, parsed.hash);
}

// True when a stored hash was made with parameters other than the current ones.
export function needsRehash(stored: string): boolean {
  const parsed = parseStored(stored);
  return !parsed || parsed.n !== N || parsed.r !== R || parsed.p !== P || parsed.hash.length !== KEY_LENGTH;
}

// Used when the login identifier matches no user, so a miss costs the same time as a wrong password.
// Uses the current parameters so the timing matches real accounts.
export const DUMMY_PASSWORD_HASH =
  `scrypt$${N}$${R}$${P}$AAAAAAAAAAAAAAAAAAAAAA==$` + Buffer.alloc(KEY_LENGTH).toString('base64');
