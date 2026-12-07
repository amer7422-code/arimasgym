import { randomBytes, scryptSync } from 'node:crypto';
import { DUMMY_PASSWORD_HASH, hashPassword, needsRehash, verifyPassword } from './password';

// A hash in the format the first release wrote: N=2^14, r=8, p=1.
function legacyHash(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return ['scrypt', 16384, 8, 1, salt.toString('base64'), hash.toString('base64')].join('$');
}

describe('password hashing', () => {
  it('uses the OWASP-equivalent parameters N=2^14, r=8, p=5', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored.startsWith('scrypt$16384$8$5$')).toBe(true);
    expect(needsRehash(stored)).toBe(false);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('correct horse battery');
    await expect(verifyPassword('correct horse battery', stored)).resolves.toBe(true);
    await expect(verifyPassword('correct horse batterY', stored)).resolves.toBe(false);
  });

  it('still verifies hashes made with the old parameters and flags them for upgrade', async () => {
    const old = legacyHash('legacy password 1');
    await expect(verifyPassword('legacy password 1', old)).resolves.toBe(true);
    await expect(verifyPassword('legacy password 2', old)).resolves.toBe(false);
    expect(needsRehash(old)).toBe(true);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([hashPassword('same password!'), hashPassword('same password!')]);
    expect(a).not.toBe(b);
  });

  it('rejects malformed or out-of-range stored values and never matches the dummy hash', async () => {
    await expect(verifyPassword('anything', 'bcrypt$whatever')).resolves.toBe(false);
    await expect(verifyPassword('anything', 'scrypt$1000$8$1$AAAA$AAAA')).resolves.toBe(false);
    await expect(verifyPassword('anything', `scrypt$${1 << 20}$8$1$AAAA$AAAA`)).resolves.toBe(false);
    await expect(verifyPassword('anything', 'scrypt$16384$8$99$AAAA$AAAA')).resolves.toBe(false);
    await expect(verifyPassword('', DUMMY_PASSWORD_HASH)).resolves.toBe(false);
    expect(needsRehash('bcrypt$whatever')).toBe(true);
  });

  it('keeps the dummy hash on the current parameters so unknown logins cost the same', () => {
    expect(DUMMY_PASSWORD_HASH.startsWith('scrypt$16384$8$5$')).toBe(true);
    expect(needsRehash(DUMMY_PASSWORD_HASH)).toBe(false);
  });
});
